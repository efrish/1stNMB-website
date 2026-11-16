/**
 * Contact CRM retry worker. The additive contact table must be authorized and
 * applied before this worker is enabled in a deployed environment.
 *
 * Only an explicit HTTP 429 rejection is retryable. Network failures, 5xx
 * responses, stale claims, and SMTP outcomes are quarantined and never
 * automatically resent.
 */
import { and, eq, lt } from "drizzle-orm";
import { contactInquiriesTable, db } from "@workspace/db";
import type { Logger } from "pino";
import {
  claimContactDelivery,
  contactCrmRetryPolicy,
  finishContactDelivery,
  quarantineStaleContactClaims,
  sendContactToCrm,
  ContactCrmDeliveryError,
  type ContactInquiryDeliveryRecord,
} from "./contactDelivery";

export function isEligibleForContactRetry(
  inquiry: {
    crmStatus: string;
    crmAttempts: number | null;
    crmLastAttemptAt: Date | string | null;
    crmError: string | null;
  },
  now = Date.now(),
): boolean {
  const attempts = inquiry.crmAttempts ?? 0;
  if (inquiry.crmStatus !== "failed" || inquiry.crmError !== "http_429") return false;
  if (attempts >= contactCrmRetryPolicy.maxAttempts) return false;
  if (attempts === 0) return false;
  if (!inquiry.crmLastAttemptAt) return true;

  const delay =
    contactCrmRetryPolicy.backoffMs[
      Math.min(attempts, contactCrmRetryPolicy.backoffMs.length - 1)
    ] ?? contactCrmRetryPolicy.backoffMs.at(-1)!;
  return now - new Date(inquiry.crmLastAttemptAt).getTime() >= delay;
}

function safeErrorCategory(error: unknown): string {
  if (error instanceof ContactCrmDeliveryError) return error.code;
  return "delivery_unknown";
}

function asDeliveryRecord(row: typeof contactInquiriesTable.$inferSelect): ContactInquiryDeliveryRecord {
  return {
    id: row.id,
    reference: row.reference,
    name: row.name,
    email: row.email,
    phone: row.phone,
    topic: row.topic,
    message: row.message,
    preferredContactMethod: row.preferredContactMethod,
    consent: row.consent,
    consentDetails: (row.consentDetails ?? {}) as Record<string, unknown>,
    attribution: (row.attribution ?? null) as Record<string, unknown> | null,
  };
}

export function startContactRetryJob(log: Logger): NodeJS.Timeout {
  const intervalMs = 60_000;
  let running = false;

  async function runOnce(): Promise<void> {
    if (running) return;
    running = true;
    try {
      await quarantineStaleContactClaims(log);

      const candidates = await db
        .select()
        .from(contactInquiriesTable)
        .where(
          and(
            eq(contactInquiriesTable.crmStatus, "failed"),
            eq(contactInquiriesTable.crmError, "http_429"),
            lt(contactInquiriesTable.crmAttempts, contactCrmRetryPolicy.maxAttempts),
          ),
        );

      for (const row of candidates) {
        if (!isEligibleForContactRetry(row)) continue;
        const attempts = row.crmAttempts ?? 0;
        const claim = await claimContactDelivery(row.id, "crm", {
          expectedStatus: row.crmStatus as "pending" | "failed",
          expectedAttempts: attempts,
          expectedErrorCategory: "http_429",
        }).catch(() => null);
        if (!claim) continue;

        const contact = asDeliveryRecord(row);
        try {
          await sendContactToCrm(contact);
        } catch (error) {
          const crmError = error instanceof ContactCrmDeliveryError ? error : null;
          const ambiguous = crmError?.outcome === "ambiguous";
          const notConfigured = crmError?.code === "not_configured";
          await finishContactDelivery(row.id, "crm", claim.attempt, {
            status: ambiguous
              ? "ambiguous"
              : notConfigured
                ? "skipped"
                : !crmError
                  ? "ambiguous"
                  : crmError.code === "incompatible_contact_contract"
                    ? "skipped"
                : crmError?.retryable
                  ? "failed"
                  : "permanent_failed",
            errorCategory: safeErrorCategory(error),
          }).catch(() => {
            log.error(
              { reference: row.reference, errorCategory: "bookkeeping_unknown" },
              "Contact retry outcome bookkeeping failed",
            );
          });
          continue;
        }

        try {
          await finishContactDelivery(row.id, "crm", claim.attempt, {
            status: "sent",
            errorCategory: null,
          });
        } catch {
          // A successful receiver response followed by a bookkeeping failure
          // is ambiguous and must never be retried automatically.
          await finishContactDelivery(row.id, "crm", claim.attempt, {
            status: "ambiguous",
            errorCategory: "bookkeeping_unknown",
          }).catch(() => {
            log.error(
              { reference: row.reference, errorCategory: "bookkeeping_unknown" },
              "Contact retry success bookkeeping failed",
            );
          });
        }
      }
    } catch {
      // Do not emit database details or candidate contact data.
      log.error({ errorCategory: "worker_database_failure" }, "Contact retry worker failed");
    } finally {
      running = false;
    }
  }

  // The entrypoint starts this only after the Phase 6 gate and HTTP listener.
  void runOnce();
  return setInterval(() => void runOnce(), intervalMs);
}