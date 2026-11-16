/**
 * CRM Retry Job
 *
 * Runs on a timer and retries applications whose CRM push received an
 * explicit retryable rejection (HTTP 409 or 429). Network and HTTP 5xx
 * outcomes are ambiguous and quarantined instead of blindly replayed.
 * Uses exponential backoff up to MAX_ATTEMPTS total attempts.
 * After MAX_ATTEMPTS the record stays in "failed" state so admins can
 * manually resend via the admin UI.
 */

import { db, applicationsTable } from "@workspace/db";
import { eq, or, and, lt } from "drizzle-orm";
import {
  claimCrmDelivery,
  finishCrmDelivery,
  isCrmIntakeConfigured,
  sendToCrm,
  sendCrmFailureAlert,
  CrmDeliveryError,
} from "../routes/applications";
import type { Logger } from "pino";

const MAX_ATTEMPTS = 5;
// Backoff delays in ms: attempt 2 → 1 min, 3 → 5 min, 4 → 15 min, 5 → 30 min
const BACKOFF_MS = [0, 60_000, 300_000, 900_000, 1_800_000];

// Applications submitted before this cutoff predate the CRM retry job and
// were already delivered to the CRM manually. They must never be re-pushed
// automatically. Override with the CRM_RETRY_CUTOFF env var (ISO 8601 date).
const DEFAULT_RETRY_CUTOFF = "2026-08-05T00:00:00Z";
const DEFAULT_CLAIM_STALE_MS = 15 * 60_000;

function getClaimStaleMs(log?: Logger): number {
  const configured = Number(process.env.CRM_CLAIM_STALE_MS);
  if (Number.isFinite(configured) && configured >= 60_000) return configured;
  if (process.env.CRM_CLAIM_STALE_MS) {
    log?.warn("CRM retry job: invalid CRM_CLAIM_STALE_MS; using default");
  }
  return DEFAULT_CLAIM_STALE_MS;
}

export function getCrmRetryCutoff(log?: Logger): Date {
  const raw = process.env.CRM_RETRY_CUTOFF;
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
    log?.warn(
      { CRM_RETRY_CUTOFF: raw },
      "CRM retry job: invalid CRM_RETRY_CUTOFF value, falling back to default cutoff",
    );
  }
  return new Date(DEFAULT_RETRY_CUTOFF);
}

/**
 * One-time backfill: mark ALL legacy applications that predate the retry job
 * as "skipped" so they are never auto-pushed to the CRM. Records submitted
 * before the cutoff were delivered manually — even a "failed"/attempted state
 * on such a record may reflect a push that succeeded but whose bookkeeping
 * update failed, so re-pushing risks duplicates. Admins can still resend
 * individual records manually via the admin UI.
 * Safe to run on every startup (idempotent: once skipped, they no longer match).
 */
export async function skipLegacyPendingApplications(log: Logger): Promise<void> {
  const cutoff = getCrmRetryCutoff(log);
  const skipped = await db
    .update(applicationsTable)
    .set({
      crmStatus: "skipped",
      crmError: null,
    })
    .where(
      and(
        or(
          eq(applicationsTable.crmStatus, "pending"),
          eq(applicationsTable.crmStatus, "failed"),
        ),
        lt(applicationsTable.submittedAt, cutoff),
      ),
    )
    .returning({ id: applicationsTable.id });

  if (skipped.length > 0) {
    log.info(
      { count: skipped.length, ids: skipped.map((s) => s.id), cutoff: cutoff.toISOString() },
      "CRM retry job: marked legacy pre-cutoff applications as skipped (already delivered manually)",
    );
  }
}

/**
 * A process can crash after claiming "sending" and before it records the
 * receiver result. Such a claim has an unknown outcome and must be quarantined
 * rather than retried. This is a status-only reconciliation; no CRM request is
 * made for stale claims, and an admin can review/resend explicitly.
 */
export async function reconcileStaleCrmClaims(log: Logger): Promise<void> {
  const staleBefore = new Date(Date.now() - getClaimStaleMs(log));
  const reconciled = await db
    .update(applicationsTable)
    .set({
      crmStatus: "ambiguous",
      crmError: "claim_stale",
    })
    .where(
      and(
        eq(applicationsTable.crmStatus, "sending"),
        lt(applicationsTable.crmLastAttemptAt, staleBefore),
      ),
    )
    .returning({ id: applicationsTable.id });

  if (reconciled.length > 0) {
    log.warn(
      { count: reconciled.length },
      "CRM retry job: stale sending claims quarantined as ambiguous",
    );
  }
}

/**
 * Pure eligibility check used as a final guard before any CRM push.
 * Returns false for legacy pre-cutoff records (pending, zero attempts)
 * even if the skip backfill has not run — defense in depth.
 */
export function isEligibleForRetry(
  app: {
    crmStatus: string;
    crmAttempts: number | null;
    crmLastAttemptAt: Date | string | null;
    submittedAt: Date | string;
    crmError?: string | null;
  },
  cutoff: Date,
  now: number = Date.now(),
): boolean {
  const attempts = app.crmAttempts ?? 0;
  if (app.crmStatus !== "pending" && app.crmStatus !== "failed") return false;
  if (
    app.crmStatus === "failed" &&
    app.crmError !== "http_409" &&
    app.crmError !== "http_429"
  ) {
    return false;
  }
  if (attempts >= MAX_ATTEMPTS) return false;

  // Legacy guard: ANY record submitted before the cutoff predates the retry
  // job and was delivered manually — never auto-push it, regardless of
  // status or attempt count (a "failed" state on a legacy record may reflect
  // a push that succeeded but whose bookkeeping update failed).
  if (new Date(app.submittedAt).getTime() < cutoff.getTime()) {
    return false;
  }

  // Enforce backoff: not eligible if the minimum delay since last attempt hasn't elapsed
  if (app.crmLastAttemptAt && attempts > 0) {
    const backoffDelay =
      BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)] ?? BACKOFF_MS[BACKOFF_MS.length - 1];
    const elapsed = now - new Date(app.crmLastAttemptAt).getTime();
    if (elapsed < backoffDelay) return false;
  }

  return true;
}

export function startCrmRetryJob(log: Logger): NodeJS.Timeout {
  const INTERVAL_MS = 60_000; // check every minute
  const cutoff = getCrmRetryCutoff(log);

  // The retry job fails closed: no CRM push happens until the one-time
  // legacy-skip backfill has completed successfully.
  let legacySkipDone = false;
  // In-process lock so overlapping timer ticks never run concurrently.
  let running = false;

  async function runOnce() {
    if (running) return;
    running = true;
    try {
      // Configuration-blocked delivery requires manual correction. Do not
      // claim pending rows or emit exhausted-retry alerts while the new intake
      // contract is unavailable.
      if (!isCrmIntakeConfigured()) {
        log.warn("CRM retry job: intake is not configured; skipping retries");
        return;
      }

      if (!legacySkipDone) {
        try {
          await skipLegacyPendingApplications(log);
          legacySkipDone = true;
        } catch (err) {
          log.error(
            { err },
            "CRM retry job: legacy-skip backfill failed; skipping CRM retries until it succeeds",
          );
          return; // fail closed — no retries until the backfill succeeds
        }
      }

      try {
        await reconcileStaleCrmClaims(log);
      } catch (err) {
        // Do not send any request if status reconciliation is unavailable.
        log.error({ err }, "CRM retry job: stale-claim reconciliation failed");
        return;
      }

      // Find all applications that need retrying:
      // status = pending or failed, AND attempts < MAX_ATTEMPTS
      const candidates = await db
        .select()
        .from(applicationsTable)
        .where(
          and(
            or(
              eq(applicationsTable.crmStatus, "pending"),
              eq(applicationsTable.crmStatus, "failed"),
            ),
            lt(applicationsTable.crmAttempts, MAX_ATTEMPTS),
          ),
        );

      for (const app of candidates) {
        const attempts = app.crmAttempts ?? 0;

        // Final guard: covers backoff and the legacy pre-cutoff rule.
        if (!isEligibleForRetry(app, cutoff)) {
          continue;
        }

        // Atomically claim the row with the expected status and attempt
        // version. If the request handler, an admin, or another retry worker
        // won the race, no CRM request is made.
        const claim = await claimCrmDelivery(app.id, {
          expectedStatus: app.crmStatus as "pending" | "failed",
          expectedAttempts: attempts,
        }).catch((err) => {
          log.error({ applicationId: app.id, err: "claim_failed" }, "CRM retry job: claim failed");
          return null;
        });
        if (!claim) continue;

        log.info({ applicationId: app.id, attempt: claim.attempt }, "CRM retry job: retrying CRM push");

        try {
          await sendToCrm({
            applicationId: app.id,
            type: app.type,
            firstName: app.firstName,
            lastName: app.lastName,
            email: app.email,
            phone: app.phone,
            data: (app.data ?? {}) as Record<string, unknown>,
            publicReference: claim.publicReference,
            submittedAt: app.submittedAt,
          });
          await finishCrmDelivery(app.id, claim.attempt, { status: "sent", error: null });
          log.info({ applicationId: app.id }, "CRM retry job: push succeeded");
        } catch (err) {
          const outcome = err instanceof CrmDeliveryError ? err.outcome : "ambiguous";
          const newAttempts = claim.attempt;
          const errCode = err instanceof CrmDeliveryError ? err.code : "delivery_unknown";
          const permanent =
            outcome === "rejected" && err instanceof CrmDeliveryError && !err.retryable;
          await finishCrmDelivery(app.id, claim.attempt, {
            status:
              outcome === "ambiguous"
                ? "ambiguous"
                : permanent
                  ? "permanent_failed"
                  : "failed",
            error: errCode,
          }).catch((bookkeepingErr) => {
            // A successful/failed POST whose status update is not confirmed
            // must not become retryable; the claim remains fenced for review.
            log.error(
              { applicationId: app.id, err: "bookkeeping_failed" },
              "CRM retry job: delivery bookkeeping failed",
            );
            void bookkeepingErr;
          });
          log.warn(
            { applicationId: app.id, attempt: newAttempts, crm: outcome },
            "CRM retry job: push did not complete",
          );

          // Ambiguous outcomes are quarantined and intentionally not alerted
          // as exhausted retries here; the admin can inspect/resend explicitly.
          if (outcome !== "ambiguous" && (permanent || newAttempts >= MAX_ATTEMPTS)) {
            try {
              const { emailSent, smsSent } = await sendCrmFailureAlert({
                applicationId: app.id,
                type: app.type,
                firstName: app.firstName,
                lastName: app.lastName,
                email: app.email,
                phone: app.phone,
                attempts: newAttempts,
                lastError: errCode,
              });
              log.warn(
                { applicationId: app.id, emailSent, smsSent },
                "CRM retry job: retries exhausted — team alerted about stuck lead",
              );
            } catch (alertErr) {
              log.error(
                { applicationId: app.id, err: alertErr },
                "CRM retry job: retries exhausted AND failed to send stuck-lead alert",
              );
            }
          }
        }
      }
    } catch (err) {
      log.error({ err }, "CRM retry job: unexpected error during run");
    } finally {
      running = false;
    }
  }

  // Run immediately on startup. runOnce itself performs the legacy-skip
  // backfill before any push and fails closed if it cannot complete, so
  // neither this call nor any timer tick can push a pre-cutoff record.
  runOnce();

  return setInterval(runOnce, INTERVAL_MS);
}
