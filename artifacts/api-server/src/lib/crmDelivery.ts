/**
 * CRM delivery bookkeeping with atomic claims.
 *
 * Every path that pushes a lead to the CRM (request handler, retry job,
 * manual admin resend) must first CLAIM the row via a single atomic UPDATE
 * that transitions it to "sending". Only the claimer that wins the UPDATE
 * may call the CRM — this makes a duplicate push impossible even when the
 * request handler and the retry job race, or when two instances run.
 *
 * Status lifecycle:
 *   pending  -> sending -> sent                (happy path)
 *   pending  -> sending -> failed  -> sending  (retry job, with backoff)
 *   sending  -> stuck                           (outcome unknown: process died
 *                                                or bookkeeping failed AFTER a
 *                                                possibly-successful send —
 *                                                NEVER auto-retried, admin
 *                                                must resend manually)
 *   skipped                                     (legacy, delivered manually)
 *
 * Crucially, a successful CRM POST followed by a failed local status update
 * must NOT be recorded as retryable: the row stays in "sending" and is later
 * moved to "stuck" by recoverStaleSendingApplications, which alerts a human
 * instead of reposting a lead that may already exist in the CRM.
 */

import { db, applicationsTable } from "@workspace/db";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Logger } from "pino";

export const MAX_ATTEMPTS = 5;

/** Statuses that automatic senders (handler, retry job) may claim from. */
export const AUTO_CLAIMABLE: string[] = ["pending", "failed"];
/** Statuses a manual admin resend may claim from (anything not in flight). */
export const MANUAL_CLAIMABLE: string[] = ["pending", "failed", "sent", "skipped", "stuck"];

/** How long a row may sit in "sending" before it is considered abandoned. */
export const STALE_SENDING_MS = 10 * 60_000;

export interface ClaimResult {
  claimed: boolean;
  /** Attempt count AFTER the claim (this attempt included). */
  attempts: number;
}

/**
 * Atomically claim an application for a CRM send.
 * Exactly one concurrent caller can win: the UPDATE only matches while the
 * row is still in an allowed status, and it moves the row to "sending" in the
 * same statement. Losers see zero rows and must NOT call the CRM.
 */
export async function claimForCrmSend(
  applicationId: number,
  allowedStatuses: string[] = AUTO_CLAIMABLE,
): Promise<ClaimResult> {
  const rows = await db
    .update(applicationsTable)
    .set({
      crmStatus: "sending",
      crmAttempts: sql`${applicationsTable.crmAttempts} + 1`,
      crmLastAttemptAt: new Date(),
    })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        inArray(applicationsTable.crmStatus, allowedStatuses),
      ),
    )
    .returning({ attempts: applicationsTable.crmAttempts });

  if (rows.length === 0) return { claimed: false, attempts: 0 };
  return { claimed: true, attempts: rows[0].attempts };
}

/**
 * Record a successful CRM send. Only transitions the row out of "sending"
 * (never clobbers a state someone else set). Throwing here means the send
 * SUCCEEDED but bookkeeping failed — callers must NOT mark the row failed;
 * leave it in "sending" for recoverStaleSendingApplications to escalate.
 */
export async function markCrmSent(applicationId: number): Promise<void> {
  await db
    .update(applicationsTable)
    .set({ crmStatus: "sent", crmError: null })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        eq(applicationsTable.crmStatus, "sending"),
      ),
    );
}

/**
 * Record a failed CRM send (the POST itself failed — outcome is known).
 * The row becomes "failed" and is eligible for the retry job's backoff.
 */
export async function markCrmFailed(applicationId: number, errMsg: string): Promise<void> {
  await db
    .update(applicationsTable)
    .set({ crmStatus: "failed", crmError: errMsg })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        eq(applicationsTable.crmStatus, "sending"),
      ),
    );
}

/**
 * Record an UNCERTAIN CRM send (timeout, 5xx, transport error after dispatch —
 * the CRM may have persisted the lead). The row becomes "stuck": it is never
 * auto-retried; a human must check the CRM and resend manually if needed.
 */
export async function markCrmStuck(applicationId: number, errMsg: string): Promise<void> {
  await db
    .update(applicationsTable)
    .set({
      crmStatus: "stuck",
      crmError:
        `Delivery outcome unknown — the CRM may already have this lead. ` +
        `Check the CRM before resending manually (auto-retry disabled to avoid duplicates). Error: ${errMsg}`,
    })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        eq(applicationsTable.crmStatus, "sending"),
      ),
    );
}

export interface StaleSendingRecord {
  id: number;
  type: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  crmAttempts: number;
}

/**
 * Move abandoned "sending" rows (older than STALE_SENDING_MS) to "stuck".
 * A stale "sending" row means the delivery outcome is UNKNOWN — the process
 * may have died before the POST, or the POST may have succeeded and only the
 * bookkeeping failed. Reposting risks a duplicate lead in the CRM, so these
 * are never auto-retried; the caller alerts a human to check the CRM and
 * resend manually if needed. Returns the rows that were transitioned.
 */
export async function recoverStaleSendingApplications(
  log: Logger,
  now: Date = new Date(),
): Promise<StaleSendingRecord[]> {
  const staleBefore = new Date(now.getTime() - STALE_SENDING_MS);
  const rows = await db
    .update(applicationsTable)
    .set({
      crmStatus: "stuck",
      crmError:
        "Delivery outcome unknown: send was in flight but never confirmed. " +
        "Check the CRM for this lead before resending manually (auto-retry disabled to avoid duplicates).",
    })
    .where(
      and(
        eq(applicationsTable.crmStatus, "sending"),
        lt(applicationsTable.crmLastAttemptAt, staleBefore),
      ),
    )
    .returning({
      id: applicationsTable.id,
      type: applicationsTable.type,
      firstName: applicationsTable.firstName,
      lastName: applicationsTable.lastName,
      email: applicationsTable.email,
      phone: applicationsTable.phone,
      crmAttempts: applicationsTable.crmAttempts,
    });

  if (rows.length > 0) {
    log.warn(
      { ids: rows.map((r) => r.id) },
      "CRM delivery: stale in-flight sends moved to 'stuck' — outcome unknown, manual check required",
    );
  }
  return rows;
}
