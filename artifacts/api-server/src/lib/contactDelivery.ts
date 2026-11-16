import nodemailer from "nodemailer";
import { and, eq, lt } from "drizzle-orm";
import { contactInquiriesTable, db } from "@workspace/db";

export type ContactDeliveryChannel = "crm" | "notificationEmail" | "borrowerEmail";
export type ContactDeliveryStatus =
  | "sent"
  | "failed"
  | "ambiguous"
  | "skipped"
  | "permanent_failed";

export type ContactInquiryDeliveryRecord = {
  id: number;
  reference: string;
  name: string;
  email: string;
  phone: string | null;
  topic: string;
  message: string;
  preferredContactMethod: string;
  consent: boolean;
  consentDetails: Record<string, unknown>;
  attribution: Record<string, unknown> | null;
};

export type ContactDeliveryLogger = {
  warn: (bindings: Record<string, unknown>, message: string) => void;
  error: (bindings: Record<string, unknown>, message: string) => void;
  info?: (bindings: Record<string, unknown>, message: string) => void;
};

export type ContactClaim = {
  attempt: number;
  reference: string;
};

export type ContactCrmDeliveryOutcome = "rejected" | "ambiguous";

export class ContactCrmDeliveryError extends Error {
  constructor(
    message: string,
    readonly outcome: ContactCrmDeliveryOutcome,
    readonly code: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "ContactCrmDeliveryError";
  }
}

type ChannelColumns = {
  statusKey: string;
  attemptsKey: string;
  lastAttemptAtKey: string;
  errorCategoryKey: string;
  status: unknown;
  attempts: unknown;
  lastAttemptAt: unknown;
  errorCategory: unknown;
};

// Resolve table fields lazily. Existing application tests and legacy callers
// can mock only applicationsTable without initializing the contact adapter.
const channelColumns: Record<ContactDeliveryChannel, () => ChannelColumns> = {
  crm: () => ({
    statusKey: "crmStatus",
    attemptsKey: "crmAttempts",
    lastAttemptAtKey: "crmLastAttemptAt",
    errorCategoryKey: "crmError",
    status: contactInquiriesTable.crmStatus,
    attempts: contactInquiriesTable.crmAttempts,
    lastAttemptAt: contactInquiriesTable.crmLastAttemptAt,
    errorCategory: contactInquiriesTable.crmError,
  }),
  notificationEmail: () => ({
    statusKey: "notificationEmailStatus",
    attemptsKey: "notificationEmailAttempts",
    lastAttemptAtKey: "notificationEmailLastAttemptAt",
    errorCategoryKey: "notificationEmailError",
    status: contactInquiriesTable.notificationEmailStatus,
    attempts: contactInquiriesTable.notificationEmailAttempts,
    lastAttemptAt: contactInquiriesTable.notificationEmailLastAttemptAt,
    errorCategory: contactInquiriesTable.notificationEmailError,
  }),
  borrowerEmail: () => ({
    statusKey: "borrowerEmailStatus",
    attemptsKey: "borrowerEmailAttempts",
    lastAttemptAtKey: "borrowerEmailLastAttemptAt",
    errorCategoryKey: "borrowerEmailError",
    status: contactInquiriesTable.borrowerEmailStatus,
    attempts: contactInquiriesTable.borrowerEmailAttempts,
    lastAttemptAt: contactInquiriesTable.borrowerEmailLastAttemptAt,
    errorCategory: contactInquiriesTable.borrowerEmailError,
  }),
};

function columnsFor(channel: ContactDeliveryChannel): ChannelColumns {
  return channelColumns[channel]();
}

/**
 * Claim ownership immediately before an outbound request. The conditional
 * update and attempt number are the cross-process concurrency fence.
 */
export async function claimContactDelivery(
  id: number,
  channel: ContactDeliveryChannel,
  options: {
    expectedStatus?: "pending" | "failed";
    expectedAttempts?: number;
    expectedErrorCategory?: string | null;
  } = {},
): Promise<ContactClaim | null> {
  const columns = columnsFor(channel);
  const expectedStatus = options.expectedStatus ?? "pending";
  const expectedAttempts = options.expectedAttempts ?? 0;
  const conditions = [
    eq(contactInquiriesTable.id, id),
    eq(columns.status as never, expectedStatus),
    eq(columns.attempts as never, expectedAttempts),
  ];
  if (options.expectedErrorCategory !== undefined) {
    conditions.push(eq(columns.errorCategory as never, options.expectedErrorCategory));
  }
  const query = db
    .update(contactInquiriesTable)
    .set({
      [columns.statusKey]: "sending",
      [columns.attemptsKey]: expectedAttempts + 1,
      [columns.lastAttemptAtKey]: new Date(),
      [columns.errorCategoryKey]: null,
    } as Record<string, unknown>)
    .where(
      and(...conditions),
    )
    .returning({
      attempt: columns.attempts as never,
      reference: contactInquiriesTable.reference,
    });

  const [claimed] = await query;
  if (!claimed) return null;

  return {
    attempt: Number((claimed as Record<string, unknown>).attempt),
    reference: String((claimed as Record<string, unknown>).reference),
  };
}

/**
 * Complete a delivery only if this worker still owns the sending claim.
 * Losing the fence is deliberately an error: the caller must not report a
 * successful delivery or issue another outbound request.
 */
export async function finishContactDelivery(
  id: number,
  channel: ContactDeliveryChannel,
  attempt: number,
  values: { status: ContactDeliveryStatus; errorCategory: string | null },
): Promise<void> {
  const columns = columnsFor(channel);
  const matched = await db
    .update(contactInquiriesTable)
    .set({
      [columns.statusKey]: values.status,
      [columns.attemptsKey]: attempt,
      [columns.lastAttemptAtKey]: new Date(),
      [columns.errorCategoryKey]: values.errorCategory,
    } as Record<string, unknown>)
    .where(
      and(
        eq(contactInquiriesTable.id, id),
        eq(columns.status as never, "sending"),
        eq(columns.attempts as never, attempt),
      ),
    )
    .returning({ id: contactInquiriesTable.id });

  if (matched.length === 0) {
    throw new Error("contact delivery fence lost before status completion");
  }
}

async function markContactChannel(
  id: number,
  channel: ContactDeliveryChannel,
  status: "skipped" | "ambiguous",
  errorCategory: string,
): Promise<void> {
  const columns = columnsFor(channel);
  await db
    .update(contactInquiriesTable)
    .set({
      [columns.statusKey]: status,
      [columns.errorCategoryKey]: errorCategory,
      [columns.lastAttemptAtKey]: new Date(),
    } as Record<string, unknown>)
    .where(
      and(
        eq(contactInquiriesTable.id, id),
        eq(columns.status as never, "pending"),
      ),
    );
}

function safeDeliveryError(error: unknown): string {
  if (error instanceof ContactCrmDeliveryError) return error.code;
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  return "delivery_unknown";
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createTransporter(): ReturnType<typeof nodemailer.createTransport> | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.GMAIL_FROM ?? process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user, pass },
  });
}

function attributionForCrm(
  attribution: Record<string, unknown> | null,
): Record<string, unknown> | undefined {
  return attribution && Object.keys(attribution).length > 0 ? attribution : undefined;
}

/**
 * The contact CRM adapter uses the existing webhook configuration and common
 * envelope keys, while keeping contact intent in the receiver's data mapping.
 * A successful HTTP response is not treated as proof of receiver deduplication.
 */
export async function sendContactToCrm(
  contact: ContactInquiryDeliveryRecord,
): Promise<void> {
  // Contact delivery has a separate opt-in URL so an old loan-only receiver
  // cannot interpret a contact as a bridge-loan lead.
  const url = process.env.CRM_CONTACT_WEBHOOK_URL;
  const secret = process.env.CRM_WEBHOOK_SECRET;
  if (!url || !secret) {
    throw new ContactCrmDeliveryError(
      "CRM webhook is not configured",
      "rejected",
      "not_configured",
    );
  }

  const idempotencyKey = `fnmb-contact-${contact.reference}`;
  const nameParts = contact.name.trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] ?? "";
  const lastName = nameParts.slice(1).join(" ") || undefined;
  if (!firstName) {
    throw new ContactCrmDeliveryError(
      "CRM contact contract requires a non-empty name",
      "rejected",
      "incompatible_contact_contract",
    );
  }
  const data: Record<string, unknown> = {
    "Contact Intent": contact.topic,
    Message: contact.message,
    "Preferred Contact Method": contact.preferredContactMethod,
    Consent: contact.consent,
    "Consent Details": contact.consentDetails,
  };
  const attribution = attributionForCrm(contact.attribution);
  if (attribution) data.Attribution = attribution;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Secret": secret,
          "Idempotency-Key": idempotencyKey,
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          source: "fnmb-website",
          applicationId: null,
          contactId: `contact-${contact.reference}`,
          type: "contact",
          publicReference: contact.reference,
          idempotencyKey,
          contactIntent: contact.topic,
          firstName,
          lastName,
          name: contact.name,
          email: contact.email,
          ...(contact.phone ? { phone: contact.phone } : {}),
          data,
          submittedAt: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
    } catch (error) {
      throw new ContactCrmDeliveryError(
        "CRM delivery outcome is unknown",
        "ambiguous",
        error instanceof Error && error.name === "AbortError"
          ? "timeout"
          : "network_error",
      );
    }

    if (!response.ok) {
      throw new ContactCrmDeliveryError(
        `CRM webhook rejected the contact inquiry (${response.status})`,
        response.status >= 500 ? "ambiguous" : "rejected",
        `http_${response.status}`,
        response.status === 429,
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function sendEmail(
  contact: ContactInquiryDeliveryRecord,
  channel: "notificationEmail" | "borrowerEmail",
  recipient: string,
  subject: string,
  html: string,
  log?: ContactDeliveryLogger,
): Promise<void> {
  let transporter: ReturnType<typeof nodemailer.createTransport> | null;
  try {
    transporter = createTransporter();
  } catch {
    await markContactChannel(contact.id, channel, "skipped", "config_failure");
    return;
  }
  if (!transporter || !recipient) {
    await markContactChannel(contact.id, channel, "skipped", "not_configured");
    return;
  }

  const claim = await claimContactDelivery(contact.id, channel);
  if (!claim) return;

  try {
    const fromAddress = process.env.GMAIL_FROM ?? process.env.SMTP_USER ?? "";
    await transporter.sendMail({
      from: `"FNMB Website" <${fromAddress}>`,
      to: recipient,
      subject,
      html,
    });
    await finishContactDelivery(contact.id, channel, claim.attempt, {
      status: "sent",
      errorCategory: null,
    });
  } catch {
    // SMTP can accept a message before a connection error. Never resend this
    // channel automatically; quarantine its outcome as ambiguous.
    try {
      await finishContactDelivery(contact.id, channel, claim.attempt, {
        status: "ambiguous",
        errorCategory: "delivery_unknown",
      });
    } catch {
      log?.error(
        { reference: contact.reference, channel, errorCategory: "bookkeeping_unknown" },
        "Contact email outcome bookkeeping failed",
      );
    }
  }
}

function teamEmailHtml(contact: ContactInquiryDeliveryRecord): string {
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
      <h1>New contact inquiry</h1>
      <p><strong>Reference:</strong> ${escapeHtml(contact.reference)}</p>
      <p><strong>Name:</strong> ${escapeHtml(contact.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(contact.email)}</p>
      <p><strong>Phone:</strong> ${escapeHtml(contact.phone ?? "")}</p>
      <p><strong>Topic:</strong> ${escapeHtml(contact.topic)}</p>
      <p><strong>Preferred contact method:</strong> ${escapeHtml(contact.preferredContactMethod)}</p>
      <p><strong>Message:</strong></p>
      <p style="white-space:pre-wrap;">${escapeHtml(contact.message)}</p>
    </div>
  `;
}

function visitorEmailHtml(contact: ContactInquiryDeliveryRecord): string {
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
      <h1>Contact inquiry received</h1>
      <p>Hello ${escapeHtml(contact.name)},</p>
      <p>We received your contact inquiry for review.</p>
      <p>Your inquiry reference is <strong>${escapeHtml(contact.reference)}</strong>.</p>
      <p>This message confirms receipt only; it is not a commitment to respond by a particular time.</p>
    </div>
  `;
}

async function deliverCrm(
  contact: ContactInquiryDeliveryRecord,
  log?: ContactDeliveryLogger,
): Promise<void> {
  if (!process.env.CRM_CONTACT_WEBHOOK_URL || !process.env.CRM_WEBHOOK_SECRET) {
    await markContactChannel(contact.id, "crm", "skipped", "not_configured");
    return;
  }

  const claim = await claimContactDelivery(contact.id, "crm");
  if (!claim) return;

  try {
    await sendContactToCrm(contact);
  } catch (error) {
    const crmError = error instanceof ContactCrmDeliveryError ? error : null;
    const ambiguous = crmError?.outcome === "ambiguous";
    const skipped =
      crmError?.code === "not_configured" ||
      crmError?.code === "incompatible_contact_contract";
    try {
      await finishContactDelivery(contact.id, "crm", claim.attempt, {
        status: ambiguous
          ? "ambiguous"
          : skipped
            ? "skipped"
            : !crmError
              ? "ambiguous"
              : crmError.retryable
                ? "failed"
                : "permanent_failed",
        errorCategory: safeDeliveryError(error),
      });
    } catch {
      // The receiver result may already be committed. A lost fence is
      // quarantined by stale-claim reconciliation, never resent here.
      log?.error(
        { reference: contact.reference, channel: "crm", errorCategory: "bookkeeping_unknown" },
        "Contact CRM outcome bookkeeping failed",
      );
    }
    return;
  }

  try {
    await finishContactDelivery(contact.id, "crm", claim.attempt, {
      status: "sent",
      errorCategory: null,
    });
  } catch {
    // The receiver may have accepted the request. A status bookkeeping
    // failure is always quarantined as ambiguous, never permanent_failed.
    try {
      await finishContactDelivery(contact.id, "crm", claim.attempt, {
        status: "ambiguous",
        errorCategory: "bookkeeping_unknown",
      });
    } catch {
      log?.error(
        { reference: contact.reference, channel: "crm", errorCategory: "bookkeeping_unknown" },
        "Contact CRM success bookkeeping failed",
      );
    }
  }
}

/**
 * Run all contact channels after the immutable row has been saved. A failure
 * or missing configuration in one channel never prevents the others.
 */
export async function deliverContactInquiry(
  contact: ContactInquiryDeliveryRecord,
  log?: ContactDeliveryLogger,
): Promise<void> {
  const teamRecipient = process.env.NOTIFICATION_EMAIL ?? "";
  const team = sendEmail(
    contact,
    "notificationEmail",
    teamRecipient,
    `New contact inquiry — ${contact.reference}`,
    teamEmailHtml(contact),
    log,
  );

  const visitor = sendEmail(
    contact,
    "borrowerEmail",
    contact.email,
    `Your contact inquiry reference: ${contact.reference}`,
    visitorEmailHtml(contact),
    log,
  );

  // Keep channels independent even when a bookkeeping query itself fails.
  const outcomes = await Promise.allSettled([team, visitor, deliverCrm(contact, log)]);
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") {
      log?.error(
        { reference: contact.reference, errorCategory: "delivery_bookkeeping_failed" },
        "Contact channel bookkeeping failed",
      );
    }
  }
}

export async function quarantineStaleContactCrmClaims(
  log: ContactDeliveryLogger,
  staleMs = 15 * 60_000,
): Promise<void> {
  const staleBefore = new Date(Date.now() - staleMs);
  const reconciled = await db
    .update(contactInquiriesTable)
    .set({
      crmStatus: "ambiguous",
      crmError: "claim_stale",
    })
    .where(
      and(
        eq(contactInquiriesTable.crmStatus, "sending"),
        lt(contactInquiriesTable.crmLastAttemptAt, staleBefore),
      ),
    )
    .returning({ id: contactInquiriesTable.id });

  if (reconciled.length > 0) {
    log.warn(
      { count: reconciled.length },
      "Contact retry job: stale CRM claims quarantined as ambiguous",
    );
  }
}

/**
 * Reconcile every contact channel's stale claim. Email channels are not
 * retried, but a process crash must still make their unknown state explicit
 * in the admin projection rather than leaving "sending" indefinitely.
 */
export async function quarantineStaleContactClaims(
  log: ContactDeliveryLogger,
  staleMs = 15 * 60_000,
): Promise<void> {
  const staleBefore = new Date(Date.now() - staleMs);
  const channels: Array<{
    status: unknown;
    lastAttemptAt: unknown;
    error: unknown;
    label: ContactDeliveryChannel;
  }> = [
    {
      status: contactInquiriesTable.crmStatus,
      lastAttemptAt: contactInquiriesTable.crmLastAttemptAt,
      error: contactInquiriesTable.crmError,
      label: "crm",
    },
    {
      status: contactInquiriesTable.notificationEmailStatus,
      lastAttemptAt: contactInquiriesTable.notificationEmailLastAttemptAt,
      error: contactInquiriesTable.notificationEmailError,
      label: "notificationEmail",
    },
    {
      status: contactInquiriesTable.borrowerEmailStatus,
      lastAttemptAt: contactInquiriesTable.borrowerEmailLastAttemptAt,
      error: contactInquiriesTable.borrowerEmailError,
      label: "borrowerEmail",
    },
  ];

  for (const channel of channels) {
    const result = await db
      .update(contactInquiriesTable)
      .set({
        [channel.label === "crm"
          ? "crmStatus"
          : channel.label === "notificationEmail"
            ? "notificationEmailStatus"
            : "borrowerEmailStatus"]: "ambiguous",
        [channel.label === "crm"
          ? "crmError"
          : channel.label === "notificationEmail"
            ? "notificationEmailError"
            : "borrowerEmailError"]: "claim_stale",
      } as Record<string, unknown>)
      .where(
        and(
          eq(channel.status as never, "sending"),
          lt(channel.lastAttemptAt as never, staleBefore),
        ),
      )
      .returning({ id: contactInquiriesTable.id });
    if (result.length > 0) {
      log.warn(
        { count: result.length, channel: channel.label },
        "Contact retry job: stale claim quarantined as ambiguous",
      );
    }
  }
}

export const contactCrmRetryPolicy = {
  maxAttempts: 5,
  backoffMs: [0, 60_000, 300_000, 900_000, 1_800_000],
} as const;