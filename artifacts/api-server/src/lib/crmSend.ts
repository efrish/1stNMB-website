/**
 * CRM webhook HTTP client with explicit delivery-outcome classification.
 *
 * A failed send is NOT always safe to retry: if the POST reached the CRM,
 * the CRM may have persisted the lead before the error surfaced (timeout
 * after dispatch, connection reset mid-response, HTTP 5xx thrown after the
 * insert). Retrying those would create a duplicate lead.
 *
 * Every error therefore carries an outcome:
 *
 *   "not_delivered" — the CRM demonstrably did NOT accept the lead:
 *       - connection never established (ECONNREFUSED, ENOTFOUND, EAI_AGAIN,
 *         ECONNABORTED before dispatch)
 *       - the CRM responded with a 4xx rejection (it processed the request
 *         and refused it; 4xx handlers reject before persisting)
 *       - local misconfiguration (missing URL/secret)
 *     → safe to auto-retry.
 *
 *   "unknown" — the request may have been accepted before the failure:
 *       - timeout/abort (the POST was dispatched; no response seen)
 *       - HTTP 5xx (the receiver may have persisted the lead and then failed)
 *       - resets/EPIPE/other transport errors after dispatch
 *       - anything unclassifiable
 *     → NEVER auto-retry; escalate to a human who checks the CRM first.
 */

export type CrmSendOutcome = "not_delivered" | "unknown";

export class CrmSendError extends Error {
  readonly outcome: CrmSendOutcome;
  constructor(message: string, outcome: CrmSendOutcome) {
    super(message);
    this.name = "CrmSendError";
    this.outcome = outcome;
  }
}

/** Extract a Node system error code (e.g. ECONNREFUSED) from a fetch error chain. */
function errorCode(err: unknown): string | undefined {
  let cur: unknown = err;
  for (let i = 0; i < 5 && cur && typeof cur === "object"; i++) {
    const c = (cur as { code?: unknown }).code;
    if (typeof c === "string") return c;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Error codes that prove the request never reached the CRM. */
const NOT_DELIVERED_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

export function classifyCrmTransportError(err: unknown): CrmSendOutcome {
  if (err instanceof Error && err.name === "AbortError") return "unknown"; // timeout after dispatch
  const code = errorCode(err);
  if (code && NOT_DELIVERED_CODES.has(code)) return "not_delivered";
  // Resets, EPIPE, half-closed sockets, or anything unidentifiable: the POST
  // may have been dispatched and accepted — treat as unknown.
  return "unknown";
}

export async function sendToCrm(
  applicationId: number,
  type: string,
  firstName: string,
  lastName: string,
  email: string,
  phone: string,
  data: Record<string, unknown>,
): Promise<void> {
  const url = process.env.CRM_WEBHOOK_URL;
  const secret = process.env.CRM_WEBHOOK_SECRET;
  if (!url || !secret) {
    throw new CrmSendError(
      "CRM webhook not configured (CRM_WEBHOOK_URL / CRM_WEBHOOK_SECRET missing)",
      "not_delivered",
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": secret,
        // Stable per-application key so the CRM can deduplicate redeliveries:
        // the same lead always presents the same key (and applicationId in
        // the body), no matter which path or attempt delivers it.
        "X-Idempotency-Key": `fnmb-application-${applicationId}`,
      },
      body: JSON.stringify({
        source: "fnmb-website",
        applicationId,
        type,
        firstName,
        lastName,
        email,
        phone,
        data,
        submittedAt: new Date().toISOString(),
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const outcome = classifyCrmTransportError(err);
    const msg = err instanceof Error ? err.message : String(err);
    throw new CrmSendError(`CRM webhook request failed: ${msg}`, outcome);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const detail = `CRM webhook responded ${response.status}: ${text.slice(0, 300)}`;
    // 4xx: the CRM processed and rejected the request without persisting it.
    // 5xx: the CRM may have persisted the lead before failing — unknown.
    throw new CrmSendError(detail, response.status < 500 ? "not_delivered" : "unknown");
  }
}

/** True when an error's outcome is ambiguous and the lead must not be auto-reposted. */
export function isUncertainCrmOutcome(err: unknown): boolean {
  return !(err instanceof CrmSendError) || err.outcome === "unknown";
}
