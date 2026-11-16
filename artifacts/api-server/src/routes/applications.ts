import { Router, type IRouter, type Request } from "express";
import { createHash, createHmac, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { db, applicationsTable } from "@workspace/db";
import { SubmitApplicationBody, SubmitHardMoneyInquiryBody, SubmitDscrInquiryBody } from "@workspace/api-zod";
import { lendingOfferFacts, buildReceiverOfferFields, receiverAttribution, hasCurrentFormEvidence, hasSavedEvidence, EVIDENCE_REVIEW_MESSAGE } from "../lib/lendingOfferFacts";
import { and, eq, or } from "drizzle-orm";
import { sendTwilioSms } from "../lib/twilio";

const router: IRouter = Router();

const HARD_MONEY_SOURCE = "hard-money-loans";
const HARD_MONEY_SCHEMA_VERSION = "hard-money-inquiry.v1";
const PUBLIC_REFERENCE_PREFIX = "FNMB";
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;
const HARD_MONEY_RATE_LIMIT = 5;
const HARD_MONEY_RATE_WINDOW_MS = 60_000;
const HARD_MONEY_RATE_MAX_CLIENTS = 10_000;

/**
 * This limiter is intentionally process-local. It protects a single API
 * process from bursts without introducing a new stateful dependency. Deploys
 * with multiple processes should put a shared rate limiter in front of this
 * endpoint as well.
 */
const hardMoneyRateBucketsByContact = new Map<string, number[]>();

export function resetHardMoneyRateLimiter(): void {
  hardMoneyRateBucketsByContact.clear();
}

function consumeHardMoneyRateLimit(clientKey: string, now = Date.now()): boolean {
  const cutoff = now - HARD_MONEY_RATE_WINDOW_MS;

  // Keep stale clients from growing the process-local map forever.
  for (const [key, timestamps] of hardMoneyRateBucketsByContact) {
    const active = timestamps.filter((timestamp) => timestamp > cutoff);
    if (active.length === 0) {
      hardMoneyRateBucketsByContact.delete(key);
    } else {
      hardMoneyRateBucketsByContact.set(key, active);
    }
  }

  let timestamps = hardMoneyRateBucketsByContact.get(clientKey);
  if (!timestamps) {
    if (hardMoneyRateBucketsByContact.size >= HARD_MONEY_RATE_MAX_CLIENTS) {
      return false;
    }
    timestamps = [];
    hardMoneyRateBucketsByContact.set(clientKey, timestamps);
  }

  if (timestamps.length >= HARD_MONEY_RATE_LIMIT) {
    return false;
  }

  timestamps.push(now);
  return true;
}

function hashNormalizedEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function createPublicReference(): string {
  // Do not derive this from contact details or the sequential database id.
  return `${PUBLIC_REFERENCE_PREFIX}-${randomBytes(12).toString("hex").toUpperCase()}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function hashIdempotencyKey(namespaceAndKey: string): string {
  return createHash("sha256").update(namespaceAndKey).digest("hex");
}

function safeDeliveryError(error: unknown): string {
  if (error instanceof CrmDeliveryError) return error.code;
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  if (error instanceof Error && error.message.includes("not configured")) {
    return "not_configured";
  }
  return "delivery_failed";
}

function normalizeIdempotencyKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim();
  if (
    key.length < 8 ||
    key.length > MAX_IDEMPOTENCY_KEY_LENGTH ||
    !/^[A-Za-z0-9._:-]+$/.test(key)
  ) {
    return null;
  }
  return key;
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.GMAIL_FROM ?? process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user, pass },
  });
}

function buildEmailHtml(type: string, firstName: string, lastName: string, email: string, phone: string, data: Record<string, unknown>) {
  const typedOffer = (data["Lending Offer Facts"] as { loanOffer?: string } | undefined)?.loanOffer;
  const typeLabel = typedOffer ? escapeHtml(typedOffer.toUpperCase()) : type === "long-term" ? "Long-Term Mortgage" : "Short-Term / Bridge Loan";
  const rows = Object.entries(data)
    .map(([k, v]) => `<tr><td style="padding:6px 12px;border-bottom:1px solid #eee;color:#666;font-size:13px;">${escapeHtml(k)}</td><td style="padding:6px 12px;border-bottom:1px solid #eee;font-size:13px;font-weight:600;">${escapeHtml(typeof v === "object" && v !== null ? JSON.stringify(v) : v)}</td></tr>`)
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f9f9f9;padding:24px;border-radius:8px;">
      <div style="background:#0B2F5B;padding:20px 24px;border-radius:6px 6px 0 0;">
        <h1 style="color:#fff;margin:0;font-size:20px;">New ${typeLabel} Inquiry</h1>
        <p style="color:#8ab4e8;margin:4px 0 0;font-size:13px;">1stNMB — prompt review requested</p>
      </div>
      <div style="background:#fff;padding:24px;border-radius:0 0 6px 6px;border:1px solid #e0e0e0;">
        <h2 style="color:#0B2F5B;font-size:16px;margin-top:0;">Applicant</h2>
         <p style="margin:0 0 4px;"><strong>${escapeHtml(firstName)} ${escapeHtml(lastName)}</strong></p>
         <p style="margin:0 0 4px;color:#555;">📧 ${escapeHtml(email)}</p>
         <p style="margin:0 0 20px;color:#555;">📞 ${escapeHtml(phone)}</p>
        <h2 style="color:#0B2F5B;font-size:16px;">Application Details</h2>
        <table style="width:100%;border-collapse:collapse;border:1px solid #eee;border-radius:4px;">
          ${rows}
        </table>
        <div style="margin-top:20px;padding:12px 16px;background:#fff3cd;border:1px solid #ffc107;border-radius:6px;">
            <strong style="color:#856404;">Review requested:</strong>
            <span style="color:#856404;"> Please review this inquiry promptly. The team aims to respond the same day or within 24–48 hours where practical; timing is not guaranteed.</span>
        </div>
        <p style="margin-top:16px;font-size:12px;color:#999;">Submitted via 1stnmb.com</p>
      </div>
    </div>
  `;
}

function buildBorrowerConfirmationHtml(firstName: string, reference: string): string {
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f9f9f9;padding:24px;">
      <div style="background:#0B2F5B;padding:20px 24px;border-radius:6px 6px 0 0;">
        <h1 style="color:#fff;margin:0;font-size:20px;">Inquiry received</h1>
        <p style="color:#8ab4e8;margin:4px 0 0;font-size:13px;">First Nationwide Mortgage Bankers</p>
      </div>
      <div style="background:#fff;padding:24px;border:1px solid #e0e0e0;">
        <p>Hello ${escapeHtml(firstName)},</p>
        <p>We received your business-purpose financing inquiry for review.</p>
        <p>Your inquiry reference is <strong>${escapeHtml(reference)}</strong>. Please keep it for your records.</p>
        <p>A team member may follow up to discuss your scenario. The team aims to respond the same day or within 24–48 hours where practical, but no response time is guaranteed.</p>
        <p style="font-size:12px;color:#777;">This message confirms receipt only; it is not an approval, commitment, or offer of financing.</p>
      </div>
    </div>
  `;
}

async function sendSmsAlert(firstName: string, lastName: string, phone: string, type: string, applicationId: number): Promise<boolean> {
  const toPhone = process.env.NOTIFICATION_PHONE;
  if (!toPhone) return false;

  const typeLabel = type === "long-term" ? "Long-Term Mortgage" : "Bridge Loan";
  const message = `🔥 HOT LEAD — FNMB\n${firstName} ${lastName} just submitted a ${typeLabel} application.\nCall them NOW: ${phone}\nView in admin: https://crm.1stnmb.com (ID #${applicationId})`;

  try {
    const twilioAccountSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioPhoneNumber = process.env.TWILIO_FROM_PHONE;

    if (!twilioAccountSid || !twilioPhoneNumber) {
      return false;
    }

    await sendTwilioSms(toPhone, twilioPhoneNumber, message);
    return true;
  } catch (smsErr) {
    // SMS failure is non-blocking — logged by caller
    throw smsErr;
  }
}

/**
 * Alert the team that a lead is stuck: its CRM push exhausted all retries.
 * Sends an email to NOTIFICATION_EMAIL and, if Twilio is configured, an SMS
 * to NOTIFICATION_PHONE. Returns which channels succeeded.
 */
export async function sendCrmFailureAlert(params: {
  applicationId: number;
  type: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  attempts: number;
  lastError: string;
}): Promise<{ emailSent: boolean; smsSent: boolean }> {
  const { applicationId, type, firstName, lastName, email, phone, attempts, lastError } = params;
  const typeLabel = type === "long-term" ? "Long-Term Mortgage" : "Short-Term / Bridge Loan";
  const result = { emailSent: false, smsSent: false };

  // Email alert
  const transporter = createTransporter();
  if (transporter) {
    const notificationEmail = process.env.NOTIFICATION_EMAIL ?? "notifications@example.com";
    const fromAddress = process.env.GMAIL_FROM ?? process.env.SMTP_USER ?? "";
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f9f9f9;padding:24px;border-radius:8px;">
        <div style="background:#8B0000;padding:20px 24px;border-radius:6px 6px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">⚠️ LEAD STUCK — CRM Delivery Failed</h1>
          <p style="color:#f0b4b4;margin:4px 0 0;font-size:13px;">1stNMB — Manual action required</p>
        </div>
        <div style="background:#fff;padding:24px;border-radius:0 0 6px 6px;border:1px solid #e0e0e0;">
           <p style="margin:0 0 16px;color:#333;">This lead could not be delivered to the CRM after <strong>${escapeHtml(attempts)} attempts</strong>. It is stuck in "failed" state and will not be retried automatically.</p>
          <h2 style="color:#0B2F5B;font-size:16px;margin-top:0;">Applicant</h2>
           <p style="margin:0 0 4px;"><strong>${escapeHtml(firstName)} ${escapeHtml(lastName)}</strong> (ID #${escapeHtml(applicationId)})</p>
           <p style="margin:0 0 4px;color:#555;">Type: ${escapeHtml(typeLabel)}</p>
           <p style="margin:0 0 4px;color:#555;">📧 ${escapeHtml(email)}</p>
           <p style="margin:0 0 20px;color:#555;">📞 ${escapeHtml(phone)}</p>
          <h2 style="color:#0B2F5B;font-size:16px;">Last Error</h2>
           <pre style="background:#f5f5f5;border:1px solid #eee;border-radius:4px;padding:12px;font-size:12px;white-space:pre-wrap;color:#8B0000;">${escapeHtml(lastError)}</pre>
          <div style="margin-top:20px;padding:12px 16px;background:#fff3cd;border:1px solid #ffc107;border-radius:6px;">
            <strong style="color:#856404;">⚡ Action Required:</strong>
            <span style="color:#856404;"> Open the admin dashboard and manually resend this lead to the CRM, or handle it directly.</span>
          </div>
        </div>
      </div>
    `;
    try {
      await transporter.sendMail({
        from: `"FNMB Website" <${fromAddress}>`,
        to: notificationEmail,
        subject: `⚠️ LEAD STUCK IN CRM — ${firstName} ${lastName} (ID #${applicationId}) — delivery failed after ${attempts} attempts`,
        html,
      });
      result.emailSent = true;
    } catch {
      // Email failure must not block the SMS channel; caller logs the outcome.
    }
  }

  // Optional SMS alert via Twilio
  const toPhone = process.env.NOTIFICATION_PHONE;
  const twilioAccountSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioPhoneNumber = process.env.TWILIO_FROM_PHONE;
  if (toPhone && twilioAccountSid && twilioPhoneNumber) {
    const message = `⚠️ FNMB LEAD STUCK\n${firstName} ${lastName} (ID #${applicationId}) failed CRM delivery after ${attempts} attempts.\nLast error: ${lastError.slice(0, 200)}\nResend from admin: https://crm.1stnmb.com`;
    try {
      await sendTwilioSms(toPhone, twilioPhoneNumber, message);
      result.smsSent = true;
    } catch {
      // SMS failure is non-blocking; caller logs the outcome.
    }
  }

  return result;
}

export type CrmDeliveryOutcome = "rejected" | "ambiguous";

export class CrmDeliveryError extends Error {
  constructor(
    message: string,
    readonly outcome: CrmDeliveryOutcome,
    readonly code: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "CrmDeliveryError";
  }
}

const CRM_INTAKE_PATH = "/api/integrations/1stnmb/leads";

type CrmApplication = {
  applicationId: number;
  type: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  data: Record<string, unknown>;
  publicReference: string | null;
  submittedAt: Date | string;
};

function crmIntakeUrl(): string {
  const rawBaseUrl = process.env.CRM_BASE_URL;
  const secret = process.env.CRM_INTAKE_SECRET;
  if (!rawBaseUrl || !secret) {
    throw new CrmDeliveryError(
      "CRM intake is not configured",
      "rejected",
      "not_configured",
    );
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(rawBaseUrl);
  } catch {
    throw new CrmDeliveryError("CRM base URL is invalid", "rejected", "invalid_configuration");
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    rawBaseUrl.includes("?") ||
    rawBaseUrl.includes("#") ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new CrmDeliveryError("CRM base URL is unsafe", "rejected", "invalid_configuration");
  }
  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}${CRM_INTAKE_PATH}`;
  return baseUrl.toString();
}

export function isCrmIntakeConfigured(): boolean {
  try {
    crmIntakeUrl();
    return true;
  } catch {
    return false;
  }
}

function parsePositiveAmount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[$,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function parseNonNegativeAmount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[$,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function optionalText(data: Record<string, unknown>, key: string): string | undefined {
  const value = data[key];
  if (typeof value !== "string") return undefined;
  const normalized = sanitizeText(value);
  return normalized || undefined;
}

export function buildCrmIntakePayload(application: CrmApplication): Record<string, unknown> {
  if ((application.data["Lending Offer Facts"] || application.data["CRM Form Type"] === "hard-money" || application.data["Inquiry Type"] === "Hard Money" || application.data["Inquiry Type"] === "DSCR") && !hasSavedEvidence(application.data)) {
    throw new CrmDeliveryError("Saved consent evidence is incomplete; reconciliation required", "rejected", "incomplete_consent_evidence");
  }
  const { data } = application;
  const stableReference = application.publicReference;
  if (!stableReference) {
    // Some historical rows predate opaque public references. Never invent an
    // identifier during retry/admin delivery: those rows require manual
    // reconciliation because a fabricated submissionId could create a second
    // CRM lead.
    throw new CrmDeliveryError(
      "Application has no stable form reference",
      "rejected",
      "mapping_error",
    );
  }
  const borrower = {
    firstName: sanitizeText(application.firstName),
    lastName: sanitizeText(application.lastName),
    email: sanitizeText(application.email),
    phone: sanitizeText(application.phone),
  };
  if (!borrower.firstName || !borrower.lastName || !borrower.email || !borrower.phone) {
    throw new CrmDeliveryError(
      "Application borrower fields cannot be mapped",
      "rejected",
      "mapping_error",
    );
  }

  const rawPurpose =
    optionalText(data, "Loan Purpose") ??
    optionalText(data, "Purpose") ??
    (application.type === "long-term" ? "purchase" : undefined);
  const purpose = rawPurpose?.toLowerCase();
  if (purpose !== "purchase" && purpose !== "refinance") {
    throw new CrmDeliveryError(
      "Application loan purpose cannot be mapped",
      "rejected",
      "mapping_error",
    );
  }

  let requestedLoanAmount = parsePositiveAmount(data["Loan Amount"]);
  if (!requestedLoanAmount && application.type === "long-term" && purpose === "purchase") {
    const purchasePrice = parsePositiveAmount(data["Purchase Price"]);
    const rawDownPayment = data["Down Payment"];
    const downPayment =
      rawDownPayment === undefined || rawDownPayment === null || rawDownPayment === ""
        ? 0
        : parseNonNegativeAmount(rawDownPayment);
    if (downPayment === null) {
      throw new CrmDeliveryError(
        "Application down payment cannot be mapped",
        "rejected",
        "mapping_error",
      );
    }
    if (purchasePrice && purchasePrice > downPayment) {
      requestedLoanAmount = purchasePrice - downPayment;
    }
  }
  if (!requestedLoanAmount) {
    throw new CrmDeliveryError(
      "Application loan amount cannot be mapped",
      "rejected",
      "mapping_error",
    );
  }

  const submittedAt = new Date(application.submittedAt);
  if (Number.isNaN(submittedAt.getTime())) {
    throw new CrmDeliveryError(
      "Application receipt timestamp is invalid",
      "rejected",
      "mapping_error",
    );
  }

  const addressLine1 =
    optionalText(data, "Address Line 1") ?? optionalText(data, "Property Address");
  const property = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(optionalText(data, "Address Line 2")
      ? { addressLine2: optionalText(data, "Address Line 2") }
      : {}),
    ...(optionalText(data, "City") ? { city: optionalText(data, "City") } : {}),
    ...(optionalText(data, "State") ? { state: optionalText(data, "State") } : {}),
    ...(optionalText(data, "Postal Code")
      ? { postalCode: optionalText(data, "Postal Code") }
      : {}),
    ...(optionalText(data, "Property Type")
      ? { propertyType: optionalText(data, "Property Type") }
      : {}),
    ...(parsePositiveAmount(data["Estimated Property Value"])
      ? { estimatedValue: parsePositiveAmount(data["Estimated Property Value"]) }
      : {}),
  };

  const attribution =
    data.Attribution && typeof data.Attribution === "object" && !Array.isArray(data.Attribution)
      ? (data.Attribution as Record<string, unknown>)
      : undefined;
  const campaign = attribution
    ? {
        ...(optionalText(attribution, "utm_campaign")
          ? { name: optionalText(attribution, "utm_campaign") }
          : {}),
        ...(optionalText(attribution, "utm_source")
          ? { source: optionalText(attribution, "utm_source") }
          : {}),
        ...(optionalText(attribution, "utm_medium")
          ? { medium: optionalText(attribution, "utm_medium") }
          : {}),
        ...(optionalText(attribution, "utm_term")
          ? { term: optionalText(attribution, "utm_term") }
          : {}),
        ...(optionalText(attribution, "utm_content")
          ? { content: optionalText(attribution, "utm_content") }
          : {}),
      }
    : {};
  const storedFormType = data["CRM Form Type"];
  const formType =
    storedFormType === "hard-money" ||
    storedFormType === "long-term" ||
    storedFormType === "short-term"
      ? storedFormType
      : application.type === "long-term"
        ? "long-term"
        : data["Inquiry Type"] === "Hard Money"
          ? "hard-money"
          : "short-term";
  const schemaVersion =
    formType === "hard-money" ? HARD_MONEY_SCHEMA_VERSION : "legacy-application.v1";

  const rental = data["Rental Information"] as { monthlyRentalIncome?: unknown; unitCount?: unknown } | undefined;
  const rentalDetails = rental &&
    typeof rental.monthlyRentalIncome === "number" && Number.isFinite(rental.monthlyRentalIncome) && rental.monthlyRentalIncome >= 0 &&
    typeof rental.unitCount === "number" && Number.isInteger(rental.unitCount) && rental.unitCount > 0
    ? { monthlyRentalIncome: rental.monthlyRentalIncome, unitCount: rental.unitCount } : undefined;
  return {
    ...buildReceiverOfferFields(data),
    submissionId: `fnmb-${stableReference}`,
    formReference: stableReference,
    submittedAt: submittedAt.toISOString(),
    borrower,
    requestedLoanAmount,
    purpose,
    source: "fnmb-website",
    tracking: {
      ...receiverAttribution(data),
      // Fixed, non-sensitive, allowlisted sender metadata only. Never copy an
      // arbitrary tracking/data object into the CRM contract.
      formType,
      schemaVersion,
    },
    ...(Object.keys(property).length > 0 || rentalDetails ? { property: { ...property, ...(rentalDetails ? { rentalDetails } : {}) } } : {}),
    ...(Object.keys(campaign).length > 0 ? { campaign } : {}),
  };
}

export async function sendToCrm(application: CrmApplication): Promise<void> {
  const url = crmIntakeUrl();
  const secret = process.env.CRM_INTAKE_SECRET;
  // crmIntakeUrl checks this as part of the fail-closed configuration gate.
  if (!secret) {
    throw new CrmDeliveryError("CRM intake is not configured", "rejected", "not_configured");
  }
  const rawJson = JSON.stringify(buildCrmIntakePayload(application));
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomBytes(24).toString("hex");
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${nonce}.${rawJson}`)
    .digest("hex");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-1stNMB-Timestamp": timestamp,
          "X-1stNMB-Nonce": nonce,
          "X-1stNMB-Signature": signature,
        },
        body: rawJson,
        signal: controller.signal,
        // Never follow a redirect with signed credentials.
        redirect: "manual",
      });
    } catch (error) {
      // A timeout, disconnect, or DNS error leaves the receiver outcome
      // unknown. Never blindly resend such a POST.
      throw new CrmDeliveryError(
        "CRM delivery outcome is unknown",
        "ambiguous",
        error instanceof Error && error.name === "AbortError" ? "timeout" : "network_error",
      );
    }
    if (response.status !== 200 && response.status !== 201) {
      // An explicit HTTP response is observable and can be retried only under
      // the receiver's idempotency contract. Preserve no response body, which
      // can contain borrower data or upstream secrets.
      throw new CrmDeliveryError(
        `CRM webhook rejected the inquiry (${response.status})`,
        response.status >= 500 && response.status !== 503 ? "ambiguous" : "rejected",
        `http_${response.status}`,
        // A 429 is an explicit rejection before acceptance and is safe to
        // retry with the same receiver idempotency key. A 5xx may be emitted
        // after the receiver inserted the lead, so quarantine it as
        // ambiguous unless the receiver contract is independently confirmed.
        response.status === 409 || response.status === 429,
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}

type ApplicationSubmission = {
  type: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  data: Record<string, unknown>;
  borrowerConfirmation?: boolean;
  idempotencyKeyHash?: string;
  idempotencyPayloadHash?: string;
  crmFormType?: "dscr" | "hard-money" | "long-term" | "short-term";
};

type CrmClaim = { attempt: number; publicReference: string | null } | null;

/**
 * Claim before a POST. The conditional update is the concurrency boundary:
 * only one worker/admin request can move a record into "sending".
 */
export async function claimCrmDelivery(
  applicationId: number,
  options: {
    expectedStatus?: "pending" | "failed" | "permanent_failed" | "skipped";
    expectedAttempts?: number;
    manual?: boolean;
  } = {},
): Promise<CrmClaim> {
  const expectedAttempts = options.expectedAttempts ?? 0;
  const statusClause = options.manual
    ? options.expectedStatus
      ? eq(applicationsTable.crmStatus, options.expectedStatus)
      : or(
          eq(applicationsTable.crmStatus, "pending"),
          eq(applicationsTable.crmStatus, "failed"),
          eq(applicationsTable.crmStatus, "permanent_failed"),
          eq(applicationsTable.crmStatus, "skipped"),
        )
    : eq(applicationsTable.crmStatus, options.expectedStatus ?? "pending");
  const query = db
    .update(applicationsTable)
    .set({
      crmStatus: "sending",
      crmAttempts: expectedAttempts + 1,
      crmLastAttemptAt: new Date(),
      crmError: null,
    })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        statusClause,
        eq(applicationsTable.crmAttempts, expectedAttempts),
      ),
    ) as unknown as {
    returning?: (fields: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
    then?: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => unknown;
  };

  if (typeof query.returning === "function") {
    const [claimed] = await query.returning({
      attempt: applicationsTable.crmAttempts,
      publicReference: applicationsTable.publicReference,
    });
    if (!claimed) return null;
    return {
      attempt: Number(claimed.attempt),
      publicReference:
        typeof claimed.publicReference === "string" ? claimed.publicReference : null,
    };
  }

  // A claim is only safe when the database tells us that the conditional
  // update matched a row.  Drizzle's PostgreSQL update builder always exposes
  // returning(); a lightweight adapter that omits it cannot prove ownership,
  // so fail closed rather than sending without an atomic claim.
  if (query.then) await (query as unknown as Promise<unknown>);
  return null;
}

export async function finishCrmDelivery(
  applicationId: number,
  attempt: number,
  values: {
    status: "sent" | "failed" | "ambiguous" | "permanent_failed";
    error: string | null;
  },
): Promise<void> {
  const query = db
    .update(applicationsTable)
    .set({
      crmStatus: values.status,
      crmAttempts: attempt,
      crmLastAttemptAt: new Date(),
      crmError: values.error,
    })
    .where(
      and(
        eq(applicationsTable.id, applicationId),
        eq(applicationsTable.crmStatus, "sending"),
        eq(applicationsTable.crmAttempts, attempt),
      ),
    )
    .returning({ id: applicationsTable.id });
  const matched = await query;
  if (matched.length === 0) {
    throw new Error("CRM delivery fence lost before status completion");
  }
}

async function updateDeliveryStatus(
  req: Request,
  applicationId: number,
  channel: "borrower" | "notification",
  status: "sent" | "failed" | "ambiguous" | "skipped",
  error: string | null,
): Promise<void> {
  const prefix = channel === "borrower" ? "borrowerEmail" : "notificationEmail";
  try {
    await db
      .update(applicationsTable)
      .set({
        [`${prefix}Status`]: status,
        [`${prefix}Attempts`]: status === "skipped" ? 0 : 1,
        [`${prefix}LastAttemptAt`]: new Date(),
        [`${prefix}Error`]: error,
      } as Record<string, unknown>)
      .where(eq(applicationsTable.id, applicationId));
  } catch (bookkeepingErr) {
    req.log.error(
      { applicationId, channel, status },
      "Application saved but email delivery bookkeeping failed",
    );
    void bookkeepingErr;
  }
}

async function sendEmail(
  req: Request,
  applicationId: number,
  channel: "borrower" | "notification",
  to: string,
  subject: string,
  html: string,
): Promise<void> {
  const transporter = createTransporter();
  if (!transporter) {
    await updateDeliveryStatus(req, applicationId, channel, "skipped", "not_configured");
    return;
  }
  try {
    const fromAddress = process.env.GMAIL_FROM ?? process.env.SMTP_USER ?? "";
    await transporter.sendMail({
      from: `"FNMB Website" <${fromAddress}>`,
      to,
      subject,
      html,
    });
    await updateDeliveryStatus(req, applicationId, channel, "sent", null);
  } catch {
    // SMTP may have accepted a message before the connection failed. Treat
    // this as ambiguous rather than retrying and risking a duplicate email.
    await updateDeliveryStatus(req, applicationId, channel, "ambiguous", "delivery_unknown");
    req.log.warn({ applicationId, channel }, "Application saved but email outcome is unknown");
  }
}

/**
 * Save first, then run independent notification and CRM delivery pipelines.
 * A successful database insert is never undone when a downstream service
 * fails, and the response never claims that an email/CRM delivery succeeded.
 */
async function saveAndDeliverApplication(
  req: Request,
  submission: ApplicationSubmission,
): Promise<{ id: number; publicReference: string } | null> {
  const { type, firstName, lastName, email, phone } = submission;
  const receiptTimestamp = new Date();
  const crmFormType =
    submission.crmFormType ?? (type === "long-term" ? "long-term" : "short-term");
  const data = {
    ...submission.data,
    "Server Receipt Timestamp": receiptTimestamp.toISOString(),
    "CRM Form Type": crmFormType,
    "CRM Schema Version":
      crmFormType === "dscr" ? "dscr-inquiry.v1" : crmFormType === "hard-money" ? HARD_MONEY_SCHEMA_VERSION : "legacy-application.v1",
  };
  const generatedReference = createPublicReference();
  let savedId: number;
  let publicReference = generatedReference;
  try {
    const [saved] = await db
      .insert(applicationsTable)
      .values({
        type,
        firstName,
        lastName,
        email,
        phone,
        data,
        submittedAt: receiptTimestamp,
        publicReference: generatedReference,
        idempotencyKeyHash: submission.idempotencyKeyHash,
        idempotencyPayloadHash: submission.idempotencyPayloadHash,
        crmStatus: "pending",
        crmAttempts: 0,
        borrowerEmailStatus: submission.borrowerConfirmation ? "pending" : "skipped",
        notificationEmailStatus: "pending",
      })
      .returning({
        id: applicationsTable.id,
        publicReference: applicationsTable.publicReference,
      });
    savedId = saved.id;
    if (typeof saved.publicReference === "string") publicReference = saved.publicReference;
  } catch (err) {
    req.log.error({ err: safeDeliveryError(err) }, "Failed to save application to database");
    return null;
  }

  const notificationEmail = process.env.NOTIFICATION_EMAIL ?? "notifications@example.com";
  await sendEmail(
    req,
    savedId,
    "notification",
    notificationEmail,
    `New ${(submission.data["Lending Offer Facts"] as { loanOffer?: string } | undefined)?.loanOffer ?? (type === "long-term" ? "Long-Term" : "Bridge Loan")} Inquiry — ${publicReference}`,
    buildEmailHtml(type, firstName, lastName, email, phone, data),
  );
  if (submission.borrowerConfirmation) {
    await sendEmail(
      req,
      savedId,
      "borrower",
      email,
      `Your 1stNMB inquiry reference: ${publicReference}`,
      buildBorrowerConfirmationHtml(firstName, publicReference),
    );
  }

  // Send optional SMS hot-lead alert via Twilio. SMS remains non-blocking and
  // is intentionally not part of the borrower-facing success promise.
  try {
    const smsSent = await sendSmsAlert(firstName, lastName, phone, type, savedId);
    req.log.info({ applicationId: savedId, sms: smsSent ? "sent" : "skipped" }, "SMS alert result");
  } catch {
    req.log.warn({ applicationId: savedId }, "Application saved but SMS alert failed");
  }

  const claim = await claimCrmDelivery(savedId, {
    expectedStatus: "pending",
    expectedAttempts: 0,
  }).catch((err) => {
    req.log.error({ applicationId: savedId, err: safeDeliveryError(err) }, "CRM claim failed");
    return null;
  });
  if (!claim) {
    req.log.warn({ applicationId: savedId }, "Application saved but CRM claim was not acquired");
    return { id: savedId, publicReference };
  }

  try {
    await sendToCrm({
      applicationId: savedId,
      type,
      firstName,
      lastName,
      email,
      phone,
      data,
      publicReference: claim.publicReference || publicReference,
      submittedAt: receiptTimestamp,
    });
    await finishCrmDelivery(savedId, claim.attempt, { status: "sent", error: null });
    req.log.info({ applicationId: savedId, crm: "sent" }, "CRM delivery result");
  } catch (crmErr) {
    const outcome = crmErr instanceof CrmDeliveryError ? crmErr.outcome : "ambiguous";
    const permanent =
      crmErr instanceof CrmDeliveryError &&
      outcome === "rejected" &&
      !crmErr.retryable;
    await finishCrmDelivery(savedId, claim.attempt, {
      status: outcome === "ambiguous" ? "ambiguous" : permanent ? "permanent_failed" : "failed",
      error: safeDeliveryError(crmErr),
    }).catch(() => {
      req.log.error({ applicationId: savedId }, "CRM delivery bookkeeping failed");
    });
    req.log.warn(
      { applicationId: savedId, crm: outcome === "ambiguous" ? "ambiguous" : "failed" },
      "Application saved but CRM delivery did not complete",
    );
  }

  return { id: savedId, publicReference };
}

const ATTRIBUTION_FIELDS = [
  "landingPath",
  "referrer",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

const ATTRIBUTION_MAX_LENGTHS: Record<(typeof ATTRIBUTION_FIELDS)[number], number> = {
  landingPath: 500,
  referrer: 500,
  utm_source: 200,
  utm_medium: 200,
  utm_campaign: 200,
  utm_term: 200,
  utm_content: 200,
};

/**
 * Attribution is optional metadata. Normalize it before the generated body
 * validator so malformed tracking data cannot reject an otherwise valid lead.
 * Only known string fields within their contract bounds are retained.
 */
function sanitizeAttribution(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const source = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const field of ATTRIBUTION_FIELDS) {
    const candidate = source[field];
    if (typeof candidate !== "string") continue;

    const normalized = sanitizeText(candidate);
    if (normalized.length <= ATTRIBUTION_MAX_LENGTHS[field]) {
      result[field] = normalized;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function trimHardMoneyBody(body: unknown): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return body;
  }

  const result = { ...(body as Record<string, unknown>) };
  const stringFields = [
    "firstName",
    "lastName",
    "email",
    "phone",
    "propertyAddress",
    "purpose",
    "propertyType",
    "businessUse",
    "closingTimeline",
    "timeline",
    "occupancy",
    "additionalCollateral",
    "additionalCollateralOccupancy",
    "notes",
    "website",
  ];

  for (const field of stringFields) {
    if (typeof result[field] === "string") {
      result[field] = sanitizeText(result[field] as string);
    }
  }
  if (!result.closingTimeline && typeof result.timeline === "string") {
    result.closingTimeline = result.timeline;
  }

  const attribution = sanitizeAttribution(result.attribution);
  if (attribution) {
    result.attribution = attribution;
  } else {
    delete result.attribution;
  }

  return result;
}

function whitelistAttribution(
  attribution: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!attribution) return undefined;

  const result: Record<string, string> = {};
  for (const field of ATTRIBUTION_FIELDS) {
    const value = attribution[field];
    if (typeof value === "string") {
      result[field] = value.trim();
    }
  }
  return result;
}

async function findByIdempotencyKey(
  keyHash: string,
): Promise<{ id: number | null; publicReference: string | null; payloadHash: string | null } | null> {
  const database = db as unknown as {
    select?: (fields: Record<string, unknown>) => {
      from: (table: unknown) => {
        where: (condition: unknown) => Promise<Array<Record<string, unknown>>>;
      };
    };
  };
  if (typeof database.select !== "function") return null;
  const [existing] = await database
    .select({
      publicReference: applicationsTable.publicReference,
      payloadHash: applicationsTable.idempotencyPayloadHash,
      id: applicationsTable.id,
    })
    .from(applicationsTable)
    .where(eq(applicationsTable.idempotencyKeyHash, keyHash));
  if (!existing) return null;
  return {
    id: typeof existing.id === "number" ? existing.id : null,
    publicReference:
      typeof existing.publicReference === "string" ? existing.publicReference : null,
    payloadHash: typeof existing.payloadHash === "string" ? existing.payloadHash : null,
  };
}

router.post("/hard-money-inquiries", async (req, res) => {
  const idempotencyKey = normalizeIdempotencyKey(req.get("Idempotency-Key"));
  if (!idempotencyKey) {
    res.status(400).json({ error: "A valid Idempotency-Key header is required" });
    return;
  }

  // Normalize whitespace before running the generated contract validator so
  // harmless surrounding whitespace is not treated as part of the value.
  const normalizedBody = trimHardMoneyBody(req.body);
  const parsed = SubmitHardMoneyInquiryBody.safeParse(normalizedBody);
  if (!parsed.success) {
    res.status(hasCurrentFormEvidence(normalizedBody) ? 400 : 428).json({ error: hasCurrentFormEvidence(normalizedBody) ? "Invalid request body" : EVIDENCE_REVIEW_MESSAGE });
    return;
  }

  const {
    firstName,
    lastName,
    email,
    phone,
    amountRequested,
    purpose,
    propertyAddress,
    propertyType,
    estimatedValue,
    existingMortgagesLiens,
    businessUse,
    closingTimeline,
    timeline,
    occupancy: parsedOccupancy,
    nonOwnerOccupiedConfirmation,
    additionalCollateral,
    additionalCollateralOccupancy,
    notes,
    contactConsent,
    loanOffer,
    marketingConsent,
    consentVersion,
    website,
    attribution: parsedAttribution,
  } = parsed.data;
  const occupancy = parsedOccupancy ?? "non-owner-occupied";
  const phoneDigits = phone.replace(/\D/g, "");

  // The generated schema checks the shape and bounds. These checks enforce
  // the endpoint's business rules that the OpenAPI schema cannot express.
  if (
    !firstName ||
    !lastName ||
    !email ||
    !phone ||
    !/^[\d+().\-\s]+$/.test(phone) ||
    phoneDigits.length < 10 ||
    phoneDigits.length > 15 ||
    !propertyAddress ||
    !propertyType ||
    !businessUse ||
    !(closingTimeline || timeline) ||
    !Number.isFinite(estimatedValue) ||
    !Number.isFinite(amountRequested) ||
    !Number.isFinite(existingMortgagesLiens) ||
    estimatedValue <= 0 ||
    amountRequested <= 0 ||
    existingMortgagesLiens < 0 ||
    (purpose !== "Purchase" && purpose !== "Refinance") ||
    occupancy !== "non-owner-occupied" ||
    (Boolean(additionalCollateral) !== Boolean(additionalCollateralOccupancy))
  ) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  // Hard-money keys historically hash the JSON-serialized string. Keep that
  // format so retries still match persisted records and the unique constraint.
  const keyHash = hashPayload(idempotencyKey);
  const payloadHash = hashPayload(parsed.data);
  try {
    const existing = await findByIdempotencyKey(keyHash);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        res.status(409).json({ error: "Idempotency-Key is already bound to a different inquiry" });
        return;
      }
      if (!existing.publicReference) {
        res.status(409).json({ error: "Existing inquiry has no public reference" });
        return;
      }
      res.status(200).json({
        reference: existing.publicReference,
        replayed: true,
        message: "Inquiry already received",
      });
      return;
    }
  } catch (err) {
    req.log.error({ err: safeDeliveryError(err) }, "Failed to check inquiry idempotency");
    res.status(500).json({ error: "Unable to verify inquiry submission" });
    return;
  }

  // Honeypot values are rejected before any database, email, SMS, or CRM
  // operation. Whitespace-only values are treated as empty after trimming.
  // Historical exact-key replays above remain receipt-only; new submissions must
  // identify the wording shown and explicitly include even a false marketing choice.
  if (!hasCurrentFormEvidence(normalizedBody)) {
    res.status(428).json({ error: EVIDENCE_REVIEW_MESSAGE });
    return;
  }
  if (website) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  // Express uses req.ip with proxy trust disabled by default. Do not use
  // X-Forwarded-For directly: clients can spoof that header. Scope each
  // process-local bucket to the normalized contact and ingress IP so a
  // shared proxy address does not rate-limit unrelated borrowers. This is
  // best-effort per-contact abuse control, not robust IP-wide security.
  const clientKey = `${req.ip || "unknown"}:${hashNormalizedEmail(email)}`;
  if (!consumeHardMoneyRateLimit(clientKey)) {
    res.set("Retry-After", String(Math.ceil(HARD_MONEY_RATE_WINDOW_MS / 1000)));
    res.status(429).json({ error: "Too many requests; please try again later" });
    return;
  }

  const attribution = whitelistAttribution(parsedAttribution);
  const data: Record<string, unknown> = {
    "Lending Offer Facts": lendingOfferFacts(loanOffer ?? "hard-money", { marketingConsent, consentVersion, contactConsent, nonOwnerOccupiedConfirmation }, new Date().toISOString()),
    "Inquiry Type": "Hard Money",
    "Property Address": propertyAddress,
    "Property Type": propertyType,
    "Estimated Property Value": estimatedValue,
    "Loan Amount": amountRequested,
    "Existing Mortgages & Liens": existingMortgagesLiens,
    Purpose: purpose,
    "Project Type": propertyType,
    "Business Use": businessUse,
    "Closing Timeline": closingTimeline || timeline,
    Occupancy: occupancy,
    "Non-Owner Occupied Confirmation": nonOwnerOccupiedConfirmation,
    "Additional Collateral": additionalCollateral ?? "",
    "Additional Collateral Occupancy": additionalCollateralOccupancy ?? "",
    Notes: notes ?? "",
    "Contact Consent": contactConsent,
    "Server Receipt Timestamp": new Date().toISOString(),
    "Schema Version": HARD_MONEY_SCHEMA_VERSION,
    Source: HARD_MONEY_SOURCE,
  };
  if (attribution) {
    data.Attribution = attribution;
  }

  const saved = await saveAndDeliverApplication(req, {
    type: "short-term",
    firstName,
    lastName,
    email,
    phone,
    data,
    borrowerConfirmation: true,
    idempotencyKeyHash: keyHash,
    idempotencyPayloadHash: payloadHash,
    crmFormType: "hard-money",
  });
  if (saved === null) {
    // A concurrent insert may have won the unique idempotency race. Re-read
    // and return its reference instead of asking the browser to duplicate it.
    const existing = await findByIdempotencyKey(keyHash).catch(() => null);
    if (existing?.payloadHash && existing.payloadHash !== payloadHash) {
      res.status(409).json({ error: "Idempotency-Key is already bound to a different inquiry" });
      return;
    }
    if (existing?.publicReference && existing.payloadHash === payloadHash) {
      res.status(200).json({
        reference: existing.publicReference,
        replayed: true,
        message: "Inquiry already received",
      });
      return;
    }
    res.status(500).json({ error: "Failed to submit inquiry" });
    return;
  }

  res.status(201).json({
    reference: saved.publicReference,
    message: "Inquiry saved for review",
  });
});

router.post("/applications", async (req, res) => {
  const idempotencyKey = normalizeIdempotencyKey(req.get("Idempotency-Key"));
  if (!idempotencyKey) {
    res.status(400).json({ error: "A valid Idempotency-Key header is required" });
    return;
  }
  const parsed = SubmitApplicationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { type, firstName, lastName, email, phone, data } = parsed.data;
  // Namespace by endpoint only. Type is part of the payload hash, so reusing
  // one key with a changed application type must conflict rather than create
  // a second lead under another key hash.
  const keyHash = hashIdempotencyKey(`application:${idempotencyKey}`);
  const payloadHash = hashPayload(parsed.data);
  try {
    const existing = await findByIdempotencyKey(keyHash);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        res.status(409).json({ error: "Idempotency-Key is already bound to a different application" });
        return;
      }
      if (existing.id === null) {
        res.status(409).json({ error: "Existing application has no identifier" });
        return;
      }
      if (!existing.publicReference) {
        res.status(409).json({ error: "Existing application has no public reference" });
        return;
      }
      res.status(200).json({
        id: existing.id,
        reference: existing.publicReference,
        message: "Application already received",
        replayed: true,
      });
      return;
    }
  } catch (err) {
    req.log.error({ err: safeDeliveryError(err) }, "Failed to check application idempotency");
    res.status(500).json({ error: "Unable to verify application submission" });
    return;
  }

  const saved = await saveAndDeliverApplication(req, {
    type,
    firstName,
    lastName,
    email,
    phone,
    data,
    idempotencyKeyHash: keyHash,
    idempotencyPayloadHash: payloadHash,
  });
  if (saved === null) {
    const existing = await findByIdempotencyKey(keyHash).catch(() => null);
    if (existing?.payloadHash && existing.payloadHash !== payloadHash) {
      res.status(409).json({ error: "Idempotency-Key is already bound to a different application" });
      return;
    }
    if (
      existing?.id !== null &&
      existing?.id !== undefined &&
      existing.publicReference &&
      existing.payloadHash === payloadHash
    ) {
      res.status(200).json({
        id: existing.id,
        reference: existing.publicReference,
        message: "Application already received",
        replayed: true,
      });
      return;
    }
    res.status(500).json({ error: "Failed to submit application" });
    return;
  }

  // Preserve the legacy response shape for existing application clients.
  res.status(201).json({
    id: saved.id,
    reference: saved.publicReference,
    message: "Application received",
  });
});

router.post("/dscr-inquiries", async (req, res) => {
  const key = normalizeIdempotencyKey(req.get("Idempotency-Key"));
  if (!key) { res.status(400).json({ error: "A valid Idempotency-Key header is required" }); return; }
  const normalized = trimHardMoneyBody(req.body);
  const parsed = SubmitDscrInquiryBody.safeParse(normalized);
  if (!parsed.success) { res.status(hasCurrentFormEvidence(normalized) ? 400 : 428).json({ error: hasCurrentFormEvidence(normalized) ? "Invalid rental inquiry" : EVIDENCE_REVIEW_MESSAGE }); return; }
  const v = parsed.data;
  const digits = v.phone.replace(/\D/g, "");
  if (!v.firstName || !v.lastName || !v.propertyAddress || !v.propertyType ||
      !/^[\d+().\-\s]+$/.test(v.phone) || digits.length < 10 || digits.length > 15 ||
      v.occupancy !== "non-owner-occupied" || v.website ||
      !Number.isFinite(v.monthlyRentalIncome) || !Number.isInteger(v.unitCount)) {
    res.status(400).json({ error: "Required rental qualifications and contact consent must be confirmed" }); return;
  }
  // Separate namespace: a key used for another kind of inquiry cannot alias DSCR.
  const keyHash = hashPayload(`dscr:${key}`);
  const payloadHash = hashPayload(v);
  const replay = async () => {
    const prior = await findByIdempotencyKey(keyHash);
    if (!prior) return false;
    if (prior.payloadHash !== payloadHash) {
      res.status(409).json({ error: "Idempotency conflict" });
    } else {
      res.status(200).json({ reference: prior.publicReference, message: "Inquiry already received", replayed: true });
    }
    return true;
  };
  try {
    if (await replay()) return;
  } catch {
    res.status(503).json({ error: "Unable to verify previous submission. Retry with the same key." }); return;
  }
  if (!hasCurrentFormEvidence(v)) {
    res.status(428).json({ error: EVIDENCE_REVIEW_MESSAGE }); return;
  }
  if (!consumeHardMoneyRateLimit(`${req.ip || "unknown"}:${hashNormalizedEmail(v.email)}`)) {
    res.set("Retry-After", "60").status(429).json({ error: "Too many requests; please try again later" }); return;
  }
  const facts = lendingOfferFacts("dscr", v, new Date().toISOString());
  const data: Record<string, unknown> = {
    "Inquiry Type": "DSCR",
    "Loan Purpose": v.purpose,
    "Loan Amount": v.amountRequested,
    "Property Address": v.propertyAddress,
    "Property Type": v.propertyType,
    "Estimated Property Value": v.estimatedValue,
    "Existing Mortgages/Liens": v.existingMortgagesLiens,
    "Occupancy": v.occupancy,
    "Non-Owner Occupied Confirmation": v.nonOwnerOccupiedConfirmation,
    "Contact Consent": v.contactConsent,
    "Lending Offer Facts": facts,
    "Rental Information": {
      monthlyRentalIncome: v.monthlyRentalIncome,
      unitCount: v.unitCount,
      ...(v.rentalIncomeBasis ? { incomeBasis: v.rentalIncomeBasis } : {}),
    },
    "Closing Timeline": v.closingTimeline ?? "",
    Notes: v.notes ?? "",
    ...(v.attribution ? { Attribution: v.attribution } : {}),
    "Schema Version": "dscr-inquiry.v1",
    // Preserve all validated inquiry facts locally. Never forward this wholesale.
    "Original Inquiry": v,
  };
  const saved = await saveAndDeliverApplication(req, {
    type: "long-term", firstName: v.firstName, lastName: v.lastName,
    email: v.email, phone: v.phone, data, borrowerConfirmation: true,
    idempotencyKeyHash: keyHash, idempotencyPayloadHash: payloadHash, crmFormType: "dscr",
  });
  if (!saved) {
    try { if (await replay()) return; } catch { /* Remain retryable with same key. */ }
    res.status(503).json({ error: "Unable to confirm receipt. Retry with the same key." }); return;
  }
  res.status(201).json({ reference: saved.publicReference, message: "Inquiry saved for review" });
});

export default router;
