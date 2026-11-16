import { createHash, randomBytes } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { eq } from "drizzle-orm";
import { SubmitContactInquiryBody } from "@workspace/api-zod";
import { contactInquiriesTable, db } from "@workspace/db";
import {
  deliverContactInquiry,
  type ContactDeliveryLogger,
  type ContactInquiryDeliveryRecord,
} from "../lib/contactDelivery";

const router: IRouter = Router();

const PUBLIC_REFERENCE_PREFIX = "FNMB-C";
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;
const CONTACT_COMPOSITE_RATE_LIMIT = 5;
const CONTACT_EMAIL_RATE_LIMIT = 5;
const CONTACT_IP_RATE_LIMIT = 100;
const CONTACT_RATE_WINDOW_MS = 60_000;
const CONTACT_RATE_MAX_CLIENTS = 10_000;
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

const compositeRateBuckets = new Map<string, number[]>();
const emailRateBuckets = new Map<string, number[]>();
const ipRateBuckets = new Map<string, number[]>();

export function resetContactRateLimiter(): void {
  compositeRateBuckets.clear();
  emailRateBuckets.clear();
  ipRateBuckets.clear();
}

function pruneRateBuckets(buckets: Map<string, number[]>, cutoff: number): void {
  for (const [key, timestamps] of buckets) {
    const active = timestamps.filter((timestamp) => timestamp > cutoff);
    if (active.length === 0) buckets.delete(key);
    else buckets.set(key, active);
  }
}

function consumeRateBucket(
  buckets: Map<string, number[]>,
  key: string,
  limit: number,
  now: number,
): number | null {
  let timestamps = buckets.get(key);
  if (!timestamps) {
    if (buckets.size >= CONTACT_RATE_MAX_CLIENTS) return CONTACT_RATE_WINDOW_MS;
    timestamps = [];
    buckets.set(key, timestamps);
  }
  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    return Math.max(1, oldest + CONTACT_RATE_WINDOW_MS - now);
  }
  timestamps.push(now);
  return null;
}

function consumeRateLimit(
  ipKey: string,
  emailKey: string,
  now = Date.now(),
): number | null {
  const cutoff = now - CONTACT_RATE_WINDOW_MS;
  pruneRateBuckets(compositeRateBuckets, cutoff);
  pruneRateBuckets(emailRateBuckets, cutoff);
  pruneRateBuckets(ipRateBuckets, cutoff);

  const retryAfterMs = [
    consumeRateBucket(
      compositeRateBuckets,
      `${ipKey}:${emailKey}`,
      CONTACT_COMPOSITE_RATE_LIMIT,
      now,
    ),
    consumeRateBucket(emailRateBuckets, emailKey, CONTACT_EMAIL_RATE_LIMIT, now),
    consumeRateBucket(ipRateBuckets, ipKey, CONTACT_IP_RATE_LIMIT, now),
  ].reduce<number | null>(
    (current, candidate) =>
      candidate === null ? current : Math.max(current ?? 0, candidate),
    null,
  );
  return retryAfterMs;
}

function sanitizeText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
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

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function hashNormalizedEmail(email: string): string {
  return hashPayload(email.trim().toLowerCase());
}

function createPublicReference(): string {
  return `${PUBLIC_REFERENCE_PREFIX}-${randomBytes(12).toString("hex").toUpperCase()}`;
}

function sanitizeAttribution(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const field of ATTRIBUTION_FIELDS) {
    if (typeof source[field] !== "string") continue;
    const normalized = sanitizeText(source[field]);
    if (normalized.length <= ATTRIBUTION_MAX_LENGTHS[field]) result[field] = normalized;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeContactBody(body: unknown): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const value = { ...(body as Record<string, unknown>) };
  for (const field of ["name", "email", "phone", "topic", "message", "preferredContactMethod", "website"]) {
    if (typeof value[field] === "string") value[field] = sanitizeText(value[field]);
  }
  const attribution = sanitizeAttribution(value.attribution);
  if (attribution) value.attribution = attribution;
  else delete value.attribution;
  return value;
}

function safeLog(req: Request): ContactDeliveryLogger {
  return {
    warn: (bindings, message) => req.log.warn(bindings, message),
    error: (bindings, message) => req.log.error(bindings, message),
    info: (bindings, message) => req.log.info(bindings, message),
  };
}

async function findByIdempotencyKey(
  idempotencyKeyHash: string,
): Promise<{ reference: string; payloadHash: string } | null> {
  const [existing] = await db
    .select({
      reference: contactInquiriesTable.reference,
      payloadHash: contactInquiriesTable.payloadHash,
    })
    .from(contactInquiriesTable)
    .where(eq(contactInquiriesTable.idempotencyKeyHash, idempotencyKeyHash));
  if (!existing) return null;
  return {
    reference: existing.reference,
    payloadHash: existing.payloadHash,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "23505") ||
    (error instanceof Error && /duplicate|unique/i.test(error.message))
  );
}

function isValidPhone(phone: string | undefined, preferredContactMethod: string): boolean {
  if (!phone) return preferredContactMethod !== "phone";
  const digits = phone.replace(/\D/g, "");
  return /^[\d+().\-\s]+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

router.post("/contact-inquiries", async (req, res) => {
  const idempotencyKey = normalizeIdempotencyKey(req.get("Idempotency-Key"));
  if (!idempotencyKey) {
    res.status(400).json({ error: "A valid Idempotency-Key header is required" });
    return;
  }

  const normalizedBody = normalizeContactBody(req.body);
  const parsed = SubmitContactInquiryBody.safeParse(normalizedBody);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const body = parsed.data;
  // Honeypot values are rejected before any database operation or delivery.
  if (body.website) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  if (!body.name || !body.message || !isValidPhone(body.phone, body.preferredContactMethod)) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  // Use the socket address, not a caller-controlled forwarded header. The
  // separate email bucket prevents rotating emails from bypassing abuse
  // control; the higher IP ceiling avoids punishing a shared proxy too hard.
  const clientIp = req.socket?.remoteAddress || "unknown";
  const retryAfterMs = consumeRateLimit(clientIp, hashNormalizedEmail(body.email));
  if (retryAfterMs !== null) {
    res.set("Retry-After", String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
    res.status(429).json({ error: "Too many requests; please try again later" });
    return;
  }

  const keyHash = hashPayload(idempotencyKey);
  const payloadHash = hashPayload(body);

  let existing: { reference: string; payloadHash: string } | null;
  try {
    existing = await findByIdempotencyKey(keyHash);
  } catch {
    req.log.error({ errorCategory: "database_unavailable" }, "Contact idempotency lookup failed");
    res.status(503).json({ error: "Unable to save inquiry" });
    return;
  }
  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      res.status(409).json({ error: "Idempotency-Key is already bound to a different inquiry" });
      return;
    }
    res.status(200).json({
      reference: existing.reference,
      replayed: true,
      message: "Inquiry already received",
    });
    return;
  }

  const attribution = sanitizeAttribution(body.attribution);
  const consentRecordedAt = new Date();
  const reference = createPublicReference();
  const consentDetails = {
    version: "contact-inquiry.v1",
    consent: true,
    recordedAt: consentRecordedAt.toISOString(),
    preferredContactMethod: body.preferredContactMethod,
  };

  let saved: { id: number; reference: string } | undefined;
  try {
    const [inserted] = await db
      .insert(contactInquiriesTable)
      .values({
        reference,
        idempotencyKeyHash: keyHash,
        payloadHash,
        name: body.name,
        email: body.email,
        phone: body.phone || null,
        topic: body.topic,
        message: body.message,
        preferredContactMethod: body.preferredContactMethod,
        consent: true,
        consentDetails,
        consentRecordedAt,
        attribution,
        crmStatus: "pending",
        crmAttempts: 0,
        notificationEmailStatus: "pending",
        notificationEmailAttempts: 0,
        borrowerEmailStatus: "pending",
        borrowerEmailAttempts: 0,
      })
      .returning({
        id: contactInquiriesTable.id,
        reference: contactInquiriesTable.reference,
      });
    saved = inserted;
  } catch (error) {
    if (!isUniqueViolation(error)) {
      req.log.error({ errorCategory: "database_unavailable" }, "Contact inquiry insert failed");
      res.status(503).json({ error: "Unable to save inquiry" });
      return;
    }

    // The database unique key is the atomic race winner. Re-read its
    // immutable payload and reference before deciding whether this request is
    // a replay, conflict, or an unavailable database.
    try {
      existing = await findByIdempotencyKey(keyHash);
    } catch {
      req.log.error(
        { errorCategory: "database_unavailable" },
        "Contact idempotency race reconciliation failed",
      );
      res.status(503).json({ error: "Unable to save inquiry" });
      return;
    }
    if (!existing) {
      req.log.error(
        { errorCategory: "database_conflict_unresolved" },
        "Contact inquiry unique conflict could not be reconciled",
      );
      res.status(503).json({ error: "Unable to save inquiry" });
      return;
    }
    if (existing.payloadHash !== payloadHash) {
      res.status(409).json({ error: "Idempotency-Key is already bound to a different inquiry" });
      return;
    }
    res.status(200).json({
      reference: existing.reference,
      replayed: true,
      message: "Inquiry already received",
    });
    return;
  }

  if (!saved) {
    res.status(503).json({ error: "Unable to save inquiry" });
    return;
  }

  const contact: ContactInquiryDeliveryRecord = {
    id: saved.id,
    reference: saved.reference,
    name: body.name,
    email: body.email,
    phone: body.phone || null,
    topic: body.topic,
    message: body.message,
    preferredContactMethod: body.preferredContactMethod,
    consent: true,
    consentDetails,
    attribution: attribution ?? null,
  };

  try {
    await deliverContactInquiry(contact, safeLog(req));
  } catch {
    // The row is the durable receipt. Delivery bookkeeping is independent and
    // a failure never turns a saved submission into a false 503 response.
    req.log.error(
      { reference: saved.reference, errorCategory: "delivery_bookkeeping_failed" },
      "Contact inquiry saved but delivery bookkeeping failed",
    );
  }

  res.status(201).json({
    reference: saved.reference,
    message: "Inquiry saved for review",
  });
});

export default router;