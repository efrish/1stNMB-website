import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import { createHash, createHmac } from "node:crypto";
import { SubmitHardMoneyInquiryBody, SubmitDscrInquiryBody } from "@workspace/api-zod";

const mocks = vi.hoisted(() => ({
  inserts: [] as Array<Record<string, unknown>>,
  records: [] as Array<Record<string, unknown> & { id: number }>,
  updates: [] as Array<Record<string, unknown>>,
  updateFailures: 0,
  crmBookkeepingFailures: 0,
  insertFailures: 0,
  lookupEnabled: false,
  lookupBlockRemaining: 0,
  lookupWaiters: [] as Array<(rows: Array<Record<string, unknown>>) => void>,
  sendMail: vi.fn(),
  fetch: vi.fn(),
  sendSms: vi.fn(),
}));

vi.mock("drizzle-orm", () => ({
  eq: (field: string, value: unknown) => ({ kind: "eq", field, value }),
  and: (...conditions: unknown[]) => ({ kind: "and", conditions }),
  or: (...conditions: unknown[]) => ({ kind: "or", conditions }),
}));

vi.mock("@workspace/db", () => ({
  applicationsTable: {
    id: "id",
    crmStatus: "crmStatus",
    crmAttempts: "crmAttempts",
    crmLastAttemptAt: "crmLastAttemptAt",
    crmError: "crmError",
    publicReference: "publicReference",
    idempotencyKeyHash: "idempotencyKeyHash",
    idempotencyPayloadHash: "idempotencyPayloadHash",
    borrowerEmailStatus: "borrowerEmailStatus",
    borrowerEmailLastAttemptAt: "borrowerEmailLastAttemptAt",
    borrowerEmailError: "borrowerEmailError",
    notificationEmailStatus: "notificationEmailStatus",
    notificationEmailLastAttemptAt: "notificationEmailLastAttemptAt",
    notificationEmailError: "notificationEmailError",
  },
  db: {
    insert: () => ({
      values: (value: Record<string, unknown>) => ({
        returning: async () => {
          if (mocks.insertFailures > 0) {
            mocks.insertFailures -= 1;
            throw new Error("database unavailable");
          }
          if (
            value.idempotencyKeyHash &&
            mocks.records.some((record) => record.idempotencyKeyHash === value.idempotencyKeyHash)
          ) {
            const duplicate = new Error("duplicate idempotency key") as Error & { code: string };
            duplicate.code = "23505";
            throw duplicate;
          }
          mocks.inserts.push(value);
          const id = mocks.records.length + 1;
          mocks.records.push({ id, ...value });
          return [{ id, publicReference: value.publicReference }];
        },
      }),
    }),
    select: () => ({
      from: () => ({
        where: async (condition: unknown) => {
          const selected = mocks.lookupEnabled
            ? mocks.records
                .filter((record) => matchesCondition(condition, record))
                .map((record) => ({
                  id: record.id,
                  publicReference: record.publicReference,
                  payloadHash: record.idempotencyPayloadHash,
                }))
            : [];

          if (mocks.lookupBlockRemaining <= 0) return selected;

          mocks.lookupBlockRemaining -= 1;
          const blocked = new Promise<Array<Record<string, unknown>>>((resolve) => {
            mocks.lookupWaiters.push(resolve);
          });
          if (mocks.lookupBlockRemaining === 0) {
            const waiters = mocks.lookupWaiters.splice(0);
            for (const resolve of waiters) resolve(selected);
          }
          return blocked;
        },
      }),
    }),
    update: () => ({
      set: (value: Record<string, unknown>) => ({
        where: (condition: unknown) => {
          const execute = async () => {
            mocks.updates.push(value);
            if (mocks.updateFailures > 0) {
              mocks.updateFailures -= 1;
              throw new Error("bookkeeping unavailable");
            }
            if (
              mocks.crmBookkeepingFailures > 0 &&
              (value.crmStatus === "sent" ||
                value.crmStatus === "failed" ||
                value.crmStatus === "ambiguous")
            ) {
              mocks.crmBookkeepingFailures -= 1;
              throw new Error("CRM bookkeeping unavailable");
            }
            const matched = mocks.records.find((record) => matchesCondition(condition, record));
            if (!matched) return [];
            Object.assign(matched, value);
            return [{ ...matched }];
          };
          return {
            returning: async () => {
              const [matched] = await execute();
              if (!matched) return [];
              return value.crmStatus === "sending"
                ? [{ attempt: matched.crmAttempts, publicReference: matched.publicReference }]
                : [{ id: matched.id }];
            },
            then: (
              resolve: (value: unknown) => unknown,
              reject: (error: unknown) => unknown,
            ) => execute().then(resolve, reject),
          };
        },
      }),
    }),
  },
}));

function matchesCondition(
  condition: unknown,
  record: Record<string, unknown>,
): boolean {
  const candidate = condition as
    | { kind: "eq"; field: string; value: unknown }
    | { kind: "and" | "or"; conditions: unknown[] };
  if (candidate.kind === "eq") return record[candidate.field] === candidate.value;
  const results = candidate.conditions.map((child) => matchesCondition(child, record));
  return candidate.kind === "and" ? results.every(Boolean) : results.some(Boolean);
}

vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: mocks.sendMail,
    }),
  },
}));

vi.mock("../lib/twilio", () => ({
  sendTwilioSms: mocks.sendSms,
}));

import app from "../app";
import {
  resetHardMoneyRateLimiter,
  sendCrmFailureAlert,
  sendToCrm,
  buildCrmIntakePayload,
} from "./applications";
import { isolatedLendingReceiver } from "./lendingReceiver.fixture";
import { lendingOfferFacts, buildReceiverOfferFields } from "../lib/lendingOfferFacts";

type HttpResponse = {
  status: number;
  body: Record<string, unknown> | string;
};

let server: http.Server;
let port: number;

function postJson(
  path: string,
  body: unknown,
  options: { idempotencyKey?: string | null } = {},
): Promise<HttpResponse> {
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
          ...((path === "/api/hard-money-inquiries" || path === "/api/applications" || path === "/api/dscr-inquiries") &&
          options.idempotencyKey !== null
            ? { "idempotency-key": options.idempotencyKey ?? "test-idempotency-key-123" }
            : {}),
        },
      },
      (response) => {
        let responseBody = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          responseBody += chunk;
        });
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode ?? 0,
              body: responseBody ? JSON.parse(responseBody) : "",
            });
          } catch {
            resolve({ status: response.statusCode ?? 0, body: responseBody });
          }
        });
      },
    );
    request.on("error", reject);
    request.end(payload);
  });
}

function postRaw(path: string, payload: string): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
        },
      },
      (response) => {
        let responseBody = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          responseBody += chunk;
        });
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode ?? 0,
              body: responseBody ? JSON.parse(responseBody) : "",
            });
          } catch {
            resolve({ status: response.statusCode ?? 0, body: responseBody });
          }
        });
      },
    );
    request.on("error", reject);
    request.end(payload);
  });
}

const validInquiry = {
  consentVersion: "lending-inquiry.v1",
  marketingConsent: false,
  occupancy: "non-owner-occupied",
  firstName: "Ada",
  lastName: "Borrower",
  email: "ada@example.com",
  phone: "(818) 371-1665",
  propertyAddress: "123 Main Street, Los Angeles, CA",
  estimatedValue: 450000,
  amountRequested: 250000,
  existingMortgagesLiens: 100000,
  purpose: "Purchase",
  propertyType: "Fix and flip",
  businessUse: "Fix and flip investment",
  closingTimeline: "30 days",
  timeline: "30 days",
  notes: "Business-purpose purchase",
  nonOwnerOccupiedConfirmation: true,
  contactConsent: true,
  attribution: {
    landingPath: "/hard-money-loans",
    utm_source: "google",
    unexpected: "must not be stored",
  },
};

beforeAll(async () => {
  server = await new Promise<http.Server>((resolve, reject) => {
    const value = app.listen(0, "127.0.0.1", () => resolve(value));
    value.on("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not expose a TCP address");
  }
  port = address.port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

beforeEach(() => {
  mocks.inserts.length = 0;
  mocks.records.length = 0;
  mocks.updates.length = 0;
  mocks.updateFailures = 0;
  mocks.crmBookkeepingFailures = 0;
  mocks.insertFailures = 0;
  mocks.lookupEnabled = false;
  mocks.lookupBlockRemaining = 0;
  mocks.lookupWaiters.length = 0;
  mocks.sendMail.mockReset();
  mocks.sendMail.mockResolvedValue(undefined);
  mocks.fetch.mockReset();
  mocks.fetch.mockResolvedValue({ ok: true, status: 200 });
  mocks.sendSms.mockReset();
  mocks.sendSms.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", mocks.fetch);
  resetHardMoneyRateLimiter();
  vi.stubEnv("SMTP_HOST", "smtp.test");
  vi.stubEnv("SMTP_USER", "sender@example.com");
  vi.stubEnv("SMTP_PASS", "not-a-real-password");
  vi.stubEnv("NOTIFICATION_PHONE", "");
  vi.stubEnv("TWILIO_ACCOUNT_SID", "");
  vi.stubEnv("TWILIO_FROM_PHONE", "");
  vi.stubEnv("CRM_BASE_URL", "https://crm.test");
  vi.stubEnv("CRM_INTAKE_SECRET", "test-intake-secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("DSCR signed-delivery preparation", () => {
  const rental = {
    ...validInquiry,
    occupancy: "non-owner-occupied",
    monthlyRentalIncome: 3500,
    unitCount: 2,
    rentalIncomeBasis: "current-lease",
    consentVersion: "lending-inquiry.v1",
    marketingConsent: false,
  };

  it("saves rental facts and consent, labels mocked email DSCR, and sends receiver-compatible fields", async () => {
    mocks.lookupEnabled = true;
    const receiver = isolatedLendingReceiver("test-intake-secret");
    mocks.fetch.mockImplementation(receiver.receive);
    const result = await postJson("/api/dscr-inquiries", rental, { idempotencyKey: "dscr-safe-test" });
    expect(result.status).toBe(201);
    const data = mocks.inserts[0].data as any;
    expect(data["Inquiry Type"]).toBe("DSCR");
    expect(data["Rental Information"]).toEqual({ monthlyRentalIncome: 3500, unitCount: 2, incomeBasis: "current-lease" });
    expect(data["Lending Offer Facts"].loanOffer).toBe("dscr");
    expect(data["Lending Offer Facts"].contactConsent.accepted).toBe(true);
    expect(data["Lending Offer Facts"].marketingConsent.accepted).toBe(false);
    expect(data["Lending Offer Facts"].occupancy.acknowledged).toBe(true);
    expect(data["Lending Offer Facts"].contactConsent.recordedAt).toMatch(/T/);
    expect(data.Attribution.utm_source).toBe("google");
    expect(mocks.sendMail.mock.calls[0][0].subject).toContain("dscr");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(receiver.stored.size).toBe(1);
    const persisted = [...receiver.stored.values()][0];
    expect(persisted.offerClassification).toBe("dscr");
    expect(persisted.property?.rentalDetails).toEqual({ monthlyRentalIncome: 3500, unitCount: 2 });
    expect(persisted.contactPrivacyConsent).toEqual({
      acknowledged: true, wording: data["Lending Offer Facts"].contactConsent.wording,
      version: "lending-inquiry.v1", acknowledgedAt: data["Lending Offer Facts"].contactConsent.recordedAt,
    });
    expect(persisted.nonOwnerOccupiedAcknowledgment?.acknowledged).toBe(true);
    expect(persisted.marketingConsent?.optedIn).toBe(false);
    expect(persisted.marketingConsent).toEqual({
      optedIn: false, wording: data["Lending Offer Facts"].marketingConsent.wording,
      version: "lending-inquiry.v1", acknowledgedAt: data["Lending Offer Facts"].marketingConsent.recordedAt,
    });
    expect(persisted.nonOwnerOccupiedAcknowledgment).toEqual({
      acknowledged: true, wording: data["Lending Offer Facts"].occupancy.wording,
      version: "lending-inquiry.v1", acknowledgedAt: data["Lending Offer Facts"].occupancy.recordedAt,
    });
    expect(persisted.tracking.landingPath).toBe("/hard-money-loans");
    expect(persisted.campaign?.source).toBe("google");
    const candidate = buildCrmIntakePayload({
      applicationId: 1, type: "long-term", firstName: rental.firstName,
      lastName: rental.lastName, email: rental.email, phone: rental.phone,
      data, publicReference: "FNMB-SAFE", submittedAt: new Date("2026-10-04T00:00:00Z"),
    });
    expect(candidate).not.toHaveProperty("lending");
    expect(candidate).toHaveProperty("property.rentalDetails.unitCount", 2);
    const again = await postJson("/api/dscr-inquiries", rental, { idempotencyKey: "dscr-safe-test" });
    expect(again.status).toBe(200);
    expect(mocks.inserts).toHaveLength(1);
    expect((await postJson("/api/dscr-inquiries", { ...rental, amountRequested: 280000 }, { idempotencyKey: "dscr-safe-test" })).status).toBe(409);
    expect(mocks.inserts).toHaveLength(1);
  });

  it("rejects absent consent, occupancy acknowledgment, and fractional units before delivery", async () => {
    for (const change of [{ contactConsent: false }, { nonOwnerOccupiedConfirmation: false }, { unitCount: 1.5 }, { phone: "not-a-phone" }]) {
      expect((await postJson("/api/dscr-inquiries", { ...rental, ...change }, { idempotencyKey: "dscr-invalid-test" })).status).toBe("contactConsent" in change || "nonOwnerOccupiedConfirmation" in change ? 428 : 400);
    }
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("maps construction and flip offers to the receiver vocabulary without losing evidence", async () => {
    const receiver = isolatedLendingReceiver("test-intake-secret");
    mocks.fetch.mockImplementation(receiver.receive);
    for (const loanOffer of ["construction", "fix-and-flip"]) {
      const result = await postJson("/api/hard-money-inquiries", { ...validInquiry, loanOffer, consentVersion: "lending-inquiry.v1", marketingConsent: true }, { idempotencyKey: `typed-${loanOffer}` });
      expect(result.status).toBe(201);
      expect((mocks.inserts.at(-1)!.data as any)["Lending Offer Facts"].loanOffer).toBe(loanOffer);
    }
    expect([...receiver.stored.values()].map(v => v.offerClassification)).toEqual(["construction", "fix_and_flip"]);
    for (const saved of receiver.stored.values()) {
      expect(saved.contactPrivacyConsent?.acknowledged).toBe(true);
      expect(saved.marketingConsent?.optedIn).toBe(true);
      expect(saved.nonOwnerOccupiedAcknowledgment?.acknowledged).toBe(true);
    }
  });

  it("verifies signed bytes, stable identities, fresh nonces and receiver duplicate handling", async () => {
    const receiver = isolatedLendingReceiver("test-intake-secret");
    mocks.fetch.mockImplementation(receiver.receive);
    const facts = lendingOfferFacts("dscr", { ...rental, contactConsent: true, nonOwnerOccupiedConfirmation: true }, "2026-10-04T00:00:00.000Z");
    const data = {
      "Lending Offer Facts": facts, "Loan Amount": 250000, "Loan Purpose": "Purchase",
      "Rental Information": { monthlyRentalIncome: 0, unitCount: 1 },
      Attribution: { landingPath: "/dscr-loans", referrer: "/" + "a".repeat(499) },
    };
    const app = { applicationId: 1, type: "long-term", firstName: "Test", lastName: "Borrower", email: "test@example.com", phone: "8185550100", data, publicReference: "FNMB-ISOLATED", submittedAt: "2026-10-04T00:00:00.000Z" };
    await Promise.all([sendToCrm(app), sendToCrm(app)]);
    expect(receiver.stored.size).toBe(1);
    const calls = mocks.fetch.mock.calls;
    expect(calls[0][1].body).toBe(calls[1][1].body);
    expect(calls[0][1].headers["X-1stNMB-Nonce"]).not.toBe(calls[1][1].headers["X-1stNMB-Nonce"]);
    expect(receiver.receive(calls[0][0], calls[0][1]).status).toBe(409);
    expect(receiver.receive(calls[0][0], { ...calls[0][1], body: calls[0][1].body + " " }).status).toBe(401);
    const stored = [...receiver.stored.values()][0];
    expect(stored.submittedAt).toBe(app.submittedAt);
    expect(stored.submissionId).toBe("fnmb-FNMB-ISOLATED");
    expect(stored.tracking.referrer).toHaveLength(200);
    expect(data.Attribution.referrer).toHaveLength(500);
    expect(stored.property?.rentalDetails?.monthlyRentalIncome).toBe(0);
    // Unknown historical wording is omitted, not fabricated from today's form.
    const legacy = lendingOfferFacts("hard-money", { contactConsent: true, nonOwnerOccupiedConfirmation: true }, app.submittedAt);
    expect(buildReceiverOfferFields({ "Lending Offer Facts": legacy })).toEqual({ offerClassification: "hard_money" });
    expect(buildReceiverOfferFields({})).toEqual({});
    const declined = lendingOfferFacts("dscr", { consentVersion: "lending-inquiry.v1", contactConsent: false, nonOwnerOccupiedConfirmation: false }, app.submittedAt);
    expect(buildReceiverOfferFields({ "Lending Offer Facts": declined })).toHaveProperty("contactPrivacyConsent.acknowledged", false);
    // Correct authentication alone must not make incompatible structures pass.
    for (const invalid of [
      { ...JSON.parse(calls[0][1].body), lending: { loanOffer: "dscr" } },
      { ...JSON.parse(calls[0][1].body), offerClassification: "fix-and-flip" },
      { ...JSON.parse(calls[0][1].body), tracking: { landingPath: { value: "/dscr" } } },
    ]) {
      const raw = JSON.stringify(invalid);
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const nonce = `invalid-${raw.length}`;
      const signature = createHmac("sha256", "test-intake-secret").update(`${timestamp}.${nonce}.${raw}`).digest("hex");
      expect(receiver.receive("https://crm.test", {
        body: raw, headers: { "X-1stNMB-Timestamp": timestamp, "X-1stNMB-Nonce": nonce, "X-1stNMB-Signature": signature },
      }).status).toBe(400);
    }
  });
});

describe.each(["hard-money", "construction", "fix-and-flip", "dscr"])("new %s consent evidence", (offer) => {
  const endpoint = offer === "dscr" ? "/api/dscr-inquiries" : "/api/hard-money-inquiries";
  const inquiry = {
    ...validInquiry, loanOffer: offer, monthlyRentalIncome: 3200, unitCount: 2,
    rentalIncomeBasis: "current-lease",
  };
  const parsedBody = (v: unknown) => (offer === "dscr" ? SubmitDscrInquiryBody : SubmitHardMoneyInquiryBody).parse(JSON.parse(JSON.stringify(v)));
  const stable = (v: any): string => Array.isArray(v) ? `[${v.map(stable).join(",")}]`
    : v && typeof v === "object" ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}` : JSON.stringify(v);
  const hash = (v: unknown) => createHash("sha256").update(stable(v)).digest("hex");

  it("retains actual true acknowledgments, exact wording/version/time and explicit false marketing; replays without delivery", async () => {
    mocks.lookupEnabled = true;
    const receiver = isolatedLendingReceiver("test-intake-secret");
    mocks.fetch.mockImplementation(receiver.receive);
    const key = `current-${offer}`;
    expect((await postJson(endpoint, inquiry, { idempotencyKey: key })).status).toBe(201);
    const saved = [...receiver.stored.values()][0];
    const facts = (mocks.inserts[0].data as any)["Lending Offer Facts"];
    expect(saved.offerClassification).toBe(offer.replaceAll("-", "_"));
    expect(saved.contactPrivacyConsent).toEqual({
      acknowledged: true, wording: facts.contactConsent.wording,
      version: "lending-inquiry.v1", acknowledgedAt: facts.contactConsent.recordedAt,
    });
    expect(saved.nonOwnerOccupiedAcknowledgment).toEqual({
      acknowledged: true, wording: facts.occupancy.wording,
      version: "lending-inquiry.v1", acknowledgedAt: facts.occupancy.recordedAt,
    });
    expect(saved.marketingConsent).toEqual({
      optedIn: false, wording: facts.marketingConsent.wording,
      version: "lending-inquiry.v1", acknowledgedAt: facts.marketingConsent.recordedAt,
    });
    expect(saved.contactPrivacyConsent?.wording).toBe("I consent to being contacted by 1stNMB regarding this loan inquiry.");
    expect(Number.isFinite(Date.parse(saved.contactPrivacyConsent!.acknowledgedAt))).toBe(true);
    // Even a held, complete record must replay the receipt, never release it.
    mocks.records[0].crmStatus = "permanent_failed";
    const calls = mocks.sendMail.mock.calls.length;
    expect((await postJson(endpoint, inquiry, { idempotencyKey: key })).status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(calls);
    expect((await postJson(endpoint, { ...inquiry, marketingConsent: true }, { idempotencyKey: key })).status).toBe(409);
  });

  it.each([
    { consentVersion: undefined }, { consentVersion: "unknown.v99" },
    { marketingConsent: undefined }, { marketingConsent: "false" },
    { contactConsent: false }, { contactConsent: undefined },
    { nonOwnerOccupiedConfirmation: false }, { nonOwnerOccupiedConfirmation: undefined },
    { occupancy: undefined },
  ])("rejects missing or invalid evidence before saving/delivering: %j", async (change) => {
    const result = await postJson(endpoint, { ...inquiry, ...change }, { idempotencyKey: `reject-${offer}` });
    expect(result.status).toBe(428);
    expect(result.body).toEqual({ error: expect.stringMatching(/refresh.*review/) });
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.sendSms).not.toHaveBeenCalled();
  });

  it("returns a preexisting incomplete record's receipt without backfill, delivery or release", async () => {
    mocks.lookupEnabled = true;
    const legacy = { ...inquiry, marketingConsent: undefined, ...(offer !== "dscr" ? { consentVersion: undefined, occupancy: undefined } : {}) };
    // Model a record written before the new-evidence gate, using the historical hash.
    const key = `legacy-${offer}`;
    mocks.records.push({
      id: 901, publicReference: "FNMB-LEGACY-TEST", crmStatus: "permanent_failed",
      idempotencyKeyHash: hash(offer === "dscr" ? `dscr:${key}` : key),
      idempotencyPayloadHash: hash(parsedBody(legacy)), data: { "Contact Consent": true },
    });
    const before = JSON.stringify(mocks.records);
    const response = await postJson(endpoint, legacy, { idempotencyKey: key });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ reference: "FNMB-LEGACY-TEST", replayed: true });
    expect(JSON.stringify(mocks.records)).toBe(before);
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe("held inquiry evidence", () => {
  it("refuses outbound delivery of incomplete historical evidence", async () => {
    const legacy = lendingOfferFacts("hard-money", { contactConsent: true, nonOwnerOccupiedConfirmation: true }, "2026-10-04T00:00:00.000Z");
    await expect(sendToCrm({
      applicationId: 999, type: "short-term", firstName: "Test", lastName: "Only",
      email: "test@example.com", phone: "8185550100", publicReference: "FNMB-HELD",
      submittedAt: "2026-10-04T00:00:00.000Z",
      data: { "Lending Offer Facts": legacy, "Loan Amount": 200000, "Loan Purpose": "Purchase" },
    })).rejects.toMatchObject({ code: "incomplete_consent_evidence", retryable: false });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/hard-money-inquiries", () => {
  it("returns typed contact parser errors without changing loan parsing", async () => {
    const malformed = await postRaw("/api/contact-inquiries", '{"name":');
    expect(malformed).toEqual({
      status: 400,
      body: { error: "Malformed JSON" },
    });

    const oversized = await postRaw(
      "/api/contact-inquiries",
      JSON.stringify({ message: "x".repeat(17 * 1024) }),
    );
    expect(oversized).toEqual({
      status: 413,
      body: { error: "Payload too large" },
    });
  });

  it.each(["Purchase", "Refinance"])("stores and delivers a %s inquiry", async (purpose) => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      purpose,
    });

    expect(response.status).toBe(201);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.inserts[0]).toMatchObject({
      type: "short-term",
      firstName: "Ada",
      lastName: "Borrower",
      email: "ada@example.com",
      phone: "(818) 371-1665",
      crmStatus: "pending",
      crmAttempts: 0,
    });

    const data = mocks.inserts[0].data as Record<string, unknown>;
    expect(data).toMatchObject({
      "Inquiry Type": "Hard Money",
      "Loan Amount": 250000,
      Purpose: purpose,
      "Project Type": "Fix and flip",
      "Property Address": "123 Main Street, Los Angeles, CA",
      "Property Type": "Fix and flip",
      "Estimated Property Value": 450000,
      "Existing Mortgages & Liens": 100000,
      "Business Use": "Fix and flip investment",
      "Closing Timeline": "30 days",
      Occupancy: "non-owner-occupied",
      "Non-Owner Occupied Confirmation": true,
      "Additional Collateral": "",
      "Additional Collateral Occupancy": "",
      Notes: "Business-purpose purchase",
      "Contact Consent": true,
      "Schema Version": "hard-money-inquiry.v1",
      Source: "hard-money-loans",
    });
    expect(typeof data["Server Receipt Timestamp"]).toBe("string");
    expect(data.Attribution).toEqual({
      landingPath: "/hard-money-loans",
      utm_source: "google",
    });

    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(response.body).toMatchObject({ message: "Inquiry saved for review" });
    expect(typeof (response.body as Record<string, unknown>).reference).toBe("string");
    expect((response.body as Record<string, unknown>).id).toBeUndefined();
    const crmPayload = JSON.parse(mocks.fetch.mock.calls[0][1].body as string);
    expect(crmPayload.source).toBe("fnmb-website");
    expect(crmPayload.requestedLoanAmount).toBe(250000);
    expect(crmPayload.purpose).toBe(purpose.toLowerCase());
    expect(crmPayload.tracking).toEqual({
      landingPath: "/hard-money-loans",
      formType: "hard-money",
      schemaVersion: "hard-money-inquiry.v1",
    });
    const reference = (response.body as Record<string, unknown>).reference;
    expect(crmPayload.formReference).toBe(reference);
    expect(crmPayload.submissionId).toBe(`fnmb-${reference}`);
    expect(mocks.fetch.mock.calls[0][0]).toBe(
      "https://crm.test/api/integrations/1stnmb/leads",
    );
    expect(mocks.fetch.mock.calls[0][1].redirect).toBe("manual");
    expect(mocks.fetch.mock.calls[0][1].headers).not.toHaveProperty("X-Webhook-Secret");
    expect(mocks.fetch.mock.calls[0][1].headers["X-1stNMB-Signature"]).toMatch(/^[a-f0-9]{64}$/);
    expect(mocks.sendMail.mock.calls[1][0].to).toBe("ada@example.com");
    expect(mocks.sendMail.mock.calls[1][0].html).toContain(reference);
  });

  it("escapes untrusted values in the shared notification formatter", async () => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      firstName: "<Ada>",
      notes: "<img src=x onerror=alert(1)>",
    });

    expect(response.status).toBe(201);
    const html = mocks.sendMail.mock.calls[0][0].html as string;
    expect(html).toContain("&lt;Ada&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img src=x onerror=alert(1)>");
  });

  it("drops overlong and malformed attribution without rejecting the inquiry", async () => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      attribution: {
        landingPath: "x".repeat(501),
        referrer: "  /source  ",
        utm_source: 42,
        unexpected: "must not be stored",
      },
    });

    expect(response.status).toBe(201);
    const data = mocks.inserts[0].data as Record<string, unknown>;
    expect(data.Attribution).toEqual({ referrer: "/source" });
  });

  it("drops a malformed attribution value without rejecting the inquiry", async () => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      attribution: "not-an-object",
    });

    expect(response.status).toBe(201);
    const data = mocks.inserts[0].data as Record<string, unknown>;
    expect(data.Attribution).toBeUndefined();
  });

  it("returns the same reference without redelivering an idempotent replay", async () => {
    mocks.lookupEnabled = true;
    const first = await postJson("/api/hard-money-inquiries", validInquiry, {
      idempotencyKey: "phase6-replay-key-1",
    });
    mocks.sendMail.mockClear();
    mocks.fetch.mockClear();
    const replay = await postJson("/api/hard-money-inquiries", validInquiry, {
      idempotencyKey: "phase6-replay-key-1",
    });

    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({
      reference: (first.body as Record<string, unknown>).reference,
      replayed: true,
    });
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.inserts[0].idempotencyKeyHash).toBe(
      createHash("sha256").update(JSON.stringify("phase6-replay-key-1")).digest("hex"),
    );
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("replays a persisted historical JSON-key hash without inserts or outbound delivery", async () => {
    mocks.lookupEnabled = true;
    const key = "historical-inquiry-key";
    const { attribution: _attribution, ...body } = validInquiry;
    const parsed = SubmitHardMoneyInquiryBody.parse(body);
    const stable = (value: unknown): string => {
      if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
      if (value && typeof value === "object") {
        const object = value as Record<string, unknown>;
        return `{${Object.keys(object).sort().map((name) => `${JSON.stringify(name)}:${stable(object[name])}`).join(",")}}`;
      }
      return JSON.stringify(value);
    };
    mocks.records.push({
      id: 42,
      publicReference: "FNMB-HISTORICAL",
      idempotencyKeyHash: createHash("sha256").update(JSON.stringify(key)).digest("hex"),
      idempotencyPayloadHash: createHash("sha256").update(stable(parsed)).digest("hex"),
    });
    const replay = await postJson("/api/hard-money-inquiries", body, { idempotencyKey: key });
    expect(replay).toMatchObject({
      status: 200,
      body: { reference: "FNMB-HISTORICAL", replayed: true },
    });
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.sendSms).not.toHaveBeenCalled();
  });

  it("creates and delivers only one inquiry when same-key submissions race", async () => {
    mocks.lookupEnabled = true;
    // Hold both pre-insert lookups until both requests have observed the same
    // empty result, then let the database unique-key race decide the winner.
    mocks.lookupBlockRemaining = 2;

    const [first, concurrent] = await Promise.all([
      postJson("/api/hard-money-inquiries", validInquiry, {
        idempotencyKey: "concurrent-same-key-1",
      }),
      postJson("/api/hard-money-inquiries", validInquiry, {
        idempotencyKey: "concurrent-same-key-1",
      }),
    ]);

    expect([first.status, concurrent.status].sort()).toEqual([200, 201]);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(first.body).toMatchObject({ reference: (concurrent.body as Record<string, unknown>).reference });
  });

  it("keeps distinct idempotency keys independent under concurrent submission", async () => {
    mocks.lookupEnabled = true;

    const [first, second] = await Promise.all([
      postJson("/api/hard-money-inquiries", validInquiry, {
        idempotencyKey: "concurrent-distinct-key-1",
      }),
      postJson("/api/hard-money-inquiries", validInquiry, {
        idempotencyKey: "concurrent-distinct-key-2",
      }),
    ]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(mocks.inserts).toHaveLength(2);
    expect(mocks.sendMail).toHaveBeenCalledTimes(4);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect((first.body as Record<string, unknown>).reference).not.toBe(
      (second.body as Record<string, unknown>).reference,
    );
  });

  it("rejects a reused idempotency key when the payload changes", async () => {
    mocks.lookupEnabled = true;
    const first = await postJson("/api/hard-money-inquiries", validInquiry, {
      idempotencyKey: "phase6-collision-key-1",
    });
    const collision = await postJson(
      "/api/hard-money-inquiries",
      { ...validInquiry, amountRequested: 275000 },
      { idempotencyKey: "phase6-collision-key-1" },
    );

    expect(first.status).toBe(201);
    expect(collision.status).toBe(409);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects owner occupancy for the subject property and scopes it to collateral", async () => {
    const invalid = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      occupancy: "owner-occupied",
      additionalCollateral: "Second property at 456 Oak Street",
      additionalCollateralOccupancy: "owner-occupied",
    });
    expect(invalid.status).toBe(428);
    expect(mocks.inserts).toHaveLength(0);

    const valid = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      additionalCollateral: "Second property at 456 Oak Street",
      additionalCollateralOccupancy: "owner-occupied",
    });
    expect(valid.status).toBe(201);
    expect((mocks.inserts[0].data as Record<string, unknown>)["Additional Collateral"]).toBe(
      "Second property at 456 Oak Street",
    );
    expect(
      (mocks.inserts[0].data as Record<string, unknown>)["Additional Collateral Occupancy"],
    ).toBe("owner-occupied");
  });

  it.each([
    { additionalCollateral: "Second property at 456 Oak Street" },
    { additionalCollateralOccupancy: "owner-occupied" },
  ])("requires collateral details and collateral occupancy together", async (overrides) => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      ...overrides,
    });

    expect(response.status).toBe(400);
    expect(mocks.inserts).toHaveLength(0);
  });

  it("rejects a missing idempotency key before any delivery", async () => {
    const response = await postJson("/api/hard-money-inquiries", validInquiry, {
      idempotencyKey: null,
    });
    expect(response.status).toBe(400);
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("treats an explicit 503 as configuration-blocked for manual correction", async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 503 });
    const response = await postJson("/api/hard-money-inquiries", validInquiry);
    expect(response.status).toBe(201);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "permanent_failed", crmError: "http_503" }),
    );
  });

  it("records an explicit 429 rejection as safely retryable", async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 429 });
    const response = await postJson("/api/hard-money-inquiries", validInquiry);
    expect(response.status).toBe(201);
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "failed", crmError: "http_429" }),
    );
  });

  it("records an ambiguous CRM outcome without an automatic retry promise", async () => {
    mocks.fetch.mockRejectedValue(new Error("socket closed"));
    const response = await postJson("/api/hard-money-inquiries", validInquiry);
    expect(response.status).toBe(201);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "ambiguous", crmError: "network_error" }),
    );
  });

  it("quarantines an SMTP failure while still attempting the independent borrower email", async () => {
    mocks.sendMail.mockRejectedValueOnce(new Error("SMTP connection closed"));

    const response = await postJson("/api/hard-money-inquiries", validInquiry);

    expect(response.status).toBe(201);
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({
        notificationEmailStatus: "ambiguous",
        notificationEmailError: "delivery_unknown",
      }),
    );
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ borrowerEmailStatus: "sent", borrowerEmailError: null }),
    );
  });

  it("does not resend email when its status bookkeeping fails", async () => {
    mocks.updateFailures = 1;

    const response = await postJson("/api/hard-money-inquiries", validInquiry);

    expect(response.status).toBe(201);
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.updates.filter((value) => "notificationEmailStatus" in value)).toHaveLength(1);
  });

  it("returns a database error before attempting email or CRM", async () => {
    mocks.insertFailures = 1;
    const response = await postJson("/api/hard-money-inquiries", validInquiry);
    expect(response.status).toBe(500);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["email", { email: "not-an-email" }],
    ["amount", { amountRequested: 0 }],
    ["purpose", { purpose: "Construction" }],
    ["consent", { contactConsent: false }],
    ["honeypot", { website: "automated submission" }],
  ])("rejects invalid %s before any write", async (_name, overrides) => {
    const response = await postJson("/api/hard-money-inquiries", {
      ...validInquiry,
      ...overrides,
    });

    expect(response.status).toBe(_name === "consent" ? 428 : 400);
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("returns 429 after the per-client short-window limit", async () => {
    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(
        await postJson("/api/hard-money-inquiries", validInquiry, {
          idempotencyKey: `rate-limit-key-${index}`,
        }),
      );
    }

    expect(responses.slice(0, 5).every((response) => response.status === 201)).toBe(true);
    expect(responses[5].status).toBe(429);
    expect(mocks.inserts).toHaveLength(5);
  });

  it("scopes the limiter by normalized email as well as ingress IP", async () => {
    const distinctEmailResponses = [];
    for (let index = 0; index < 6; index += 1) {
      distinctEmailResponses.push(
        await postJson(
          "/api/hard-money-inquiries",
          {
            ...validInquiry,
            email: `borrower-${index}@example.com`,
          },
          { idempotencyKey: `distinct-email-rate-key-${index}` },
        ),
      );
    }
    expect(distinctEmailResponses.every((response) => response.status === 201)).toBe(true);

    resetHardMoneyRateLimiter();
    const sameEmailResponses = [];
    for (let index = 0; index < 6; index += 1) {
      sameEmailResponses.push(
        await postJson("/api/hard-money-inquiries", validInquiry, {
          idempotencyKey: `same-email-rate-key-${index}`,
        }),
      );
    }
    expect(sameEmailResponses.slice(0, 5).every((response) => response.status === 201)).toBe(true);
    expect(sameEmailResponses[5].status).toBe(429);
  });
});

describe("POST /api/applications", () => {
  it("sends hot-lead staff alerts to the production CRM destination", async () => {
    vi.stubEnv("NOTIFICATION_PHONE", "+18185550100");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC-test");
    vi.stubEnv("TWILIO_FROM_PHONE", "+18185550101");

    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Alert",
      lastName: "Destination",
      email: "alert@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    });

    expect(response.status).toBe(201);
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    const body = mocks.sendSms.mock.calls[0][2];
    expect(body).toContain("View in admin: https://crm.1stnmb.com (ID #1)");
    expect(body).not.toContain("web-enhancer-efrish.replit.app");
  });

  it("sends failed-delivery staff alerts to the production CRM destination", async () => {
    vi.stubEnv("NOTIFICATION_PHONE", "+18185550100");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC-test");
    vi.stubEnv("TWILIO_FROM_PHONE", "+18185550101");

    const result = await sendCrmFailureAlert({
      applicationId: 42,
      type: "short-term",
      firstName: "Failed",
      lastName: "Destination",
      email: "failed@example.com",
      phone: "2025550123",
      attempts: 3,
      lastError: "delivery_failed",
    });

    expect(result).toEqual({ emailSent: true, smsSent: true });
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    const body = mocks.sendSms.mock.calls[0][2];
    expect(body).toContain("Resend from admin: https://crm.1stnmb.com");
    expect(body).not.toContain("web-enhancer-efrish.replit.app");
  });

  it("preserves the application pipeline and maps the new short-term fields", async () => {
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Legacy",
      lastName: "Applicant",
      email: "legacy@example.com",
      phone: "2025550123",
      data: {
        "Loan Amount": "$100,000",
        "Loan Purpose": "refinance",
        "Address Line 1": "123 Main Street",
        City: "Los Angeles",
        State: "CA",
        "Postal Code": "90001",
        tracking: { ssn: "must-not-pass-through", arbitrary: "value" },
        "CRM Schema Version": "attacker-controlled",
      },
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: 1,
      reference: expect.stringMatching(/^FNMB-/),
      message: "Application received",
    });
    expect(mocks.inserts[0]).toMatchObject({
      type: "short-term",
      firstName: "Legacy",
      lastName: "Applicant",
      data: expect.objectContaining({
        "Loan Amount": "$100,000",
        "Loan Purpose": "refinance",
      }),
    });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(mocks.fetch.mock.calls[0][1].body as string);
    expect(payload).toMatchObject({
      requestedLoanAmount: 100000,
      purpose: "refinance",
      tracking: {
        formType: "short-term",
        schemaVersion: "legacy-application.v1",
      },
      property: {
        addressLine1: "123 Main Street",
        city: "Los Angeles",
        state: "CA",
        postalCode: "90001",
      },
    });
    expect(payload).not.toHaveProperty("data");
    expect(payload.tracking).not.toHaveProperty("ssn");
    expect(payload.tracking).not.toHaveProperty("arbitrary");
  });

  it("permanently rejects CRM mapping for a legacy short-term row missing purpose without suppressing email", async () => {
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Legacy",
      lastName: "Applicant",
      email: "legacy@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000" },
    });

    expect(response.status).toBe(201);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "permanent_failed", crmError: "mapping_error" }),
    );
  });

  it("derives a long-term purchase amount while preserving the server receipt timestamp", async () => {
    const response = await postJson("/api/applications", {
      type: "long-term",
      firstName: "Long",
      lastName: "Term",
      email: "long@example.com",
      phone: "2025550123",
      data: { "Purchase Price": "$500,000", "Down Payment": "$100,000" },
    });

    expect(response.status).toBe(201);
    const payload = JSON.parse(mocks.fetch.mock.calls[0][1].body as string);
    expect(payload.requestedLoanAmount).toBe(400000);
    expect(payload.purpose).toBe("purchase");
    expect(payload.tracking).toEqual({
      formType: "long-term",
      schemaVersion: "legacy-application.v1",
    });
    expect(payload.submittedAt).toBe(
      (mocks.inserts[0].data as Record<string, unknown>)["Server Receipt Timestamp"],
    );
  });

  it("replays the same application payload without redelivery and rejects changed payloads", async () => {
    mocks.lookupEnabled = true;
    const body = {
      type: "short-term",
      firstName: "Ida",
      lastName: "Potent",
      email: "ida@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    };
    const first = await postJson("/api/applications", body, { idempotencyKey: "application-key-1" });
    const replay = await postJson("/api/applications", body, { idempotencyKey: "application-key-1" });
    const changed = await postJson(
      "/api/applications",
      { ...body, data: { ...body.data, "Loan Amount": "$120,000" } },
      { idempotencyKey: "application-key-1" },
    );
    const changedType = await postJson(
      "/api/applications",
      { ...body, type: "long-term" },
      { idempotencyKey: "application-key-1" },
    );

    expect(first.status).toBe(201);
    expect(mocks.inserts[0].idempotencyKeyHash).toBe(
      createHash("sha256").update("application:application-key-1").digest("hex"),
    );
    expect(replay).toMatchObject({
      status: 200,
      body: {
        id: 1,
        reference: (first.body as Record<string, unknown>).reference,
        replayed: true,
      },
    });
    expect(changed.status).toBe(409);
    expect(changedType.status).toBe(409);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("returns the winning reference when same-key application inserts race", async () => {
    mocks.lookupEnabled = true;
    mocks.lookupBlockRemaining = 2;
    const body = {
      type: "short-term",
      firstName: "Race",
      lastName: "Safe",
      email: "race@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    };

    const [first, second] = await Promise.all([
      postJson("/api/applications", body, { idempotencyKey: "application-race-key-1" }),
      postJson("/api/applications", body, { idempotencyKey: "application-race-key-1" }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toMatchObject({
      id: 1,
      reference: (second.body as Record<string, unknown>).reference,
    });
    expect(typeof (first.body as Record<string, unknown>).reference).toBe("string");
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("requires a valid application idempotency key before writing", async () => {
    const response = await postJson(
      "/api/applications",
      {
        type: "short-term",
        firstName: "No",
        lastName: "Key",
        email: "nokey@example.com",
        phone: "2025550123",
        data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
      },
      { idempotencyKey: null },
    );
    expect(response.status).toBe(400);
    expect(mocks.inserts).toHaveLength(0);
  });

  it("keeps notification email independent when CRM intake configuration is missing", async () => {
    vi.stubEnv("CRM_BASE_URL", "");
    vi.stubEnv("CRM_INTAKE_SECRET", "");
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Email",
      lastName: "Only",
      email: "email@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    });

    expect(response.status).toBe(201);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "permanent_failed", crmError: "not_configured" }),
    );
  });

  it.each(["-$10,000", "not-an-amount"])(
    "does not infer zero from an invalid long-term down payment: %s",
    async (downPayment) => {
      const response = await postJson("/api/applications", {
        type: "long-term",
        firstName: "Invalid",
        lastName: "Downpayment",
        email: "invalid-down@example.com",
        phone: "2025550123",
        data: { "Purchase Price": "$500,000", "Down Payment": downPayment },
      });

      expect(response.status).toBe(201);
      expect(mocks.sendMail).toHaveBeenCalledTimes(1);
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.updates).toContainEqual(
        expect.objectContaining({ crmStatus: "permanent_failed", crmError: "mapping_error" }),
      );
    },
  );

  it("accepts an explicit zero long-term down payment", async () => {
    const response = await postJson("/api/applications", {
      type: "long-term",
      firstName: "Zero",
      lastName: "Downpayment",
      email: "zero-down@example.com",
      phone: "2025550123",
      data: { "Purchase Price": "$500,000", "Down Payment": "$0" },
    });

    expect(response.status).toBe(201);
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body as string).requestedLoanAmount).toBe(
      500000,
    );
  });

  it("does not send empty borrower strings to CRM", async () => {
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "   ",
      lastName: "Borrower",
      email: "empty-name@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    });

    expect(response.status).toBe(201);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus: "permanent_failed", crmError: "mapping_error" }),
    );
  });

  it("signs the exact raw JSON and uses a fresh nonce for an explicit 409 retry", async () => {
    mocks.fetch
      .mockResolvedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ status: 201 });
    const application = {
      applicationId: 7,
      type: "short-term",
      firstName: "Signed",
      lastName: "Borrower",
      email: "signed@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$175,000", "Loan Purpose": "purchase" },
      publicReference: "FNMB-SIGNED-REFERENCE",
      submittedAt: "2026-09-01T12:34:56.000Z",
    };

    await expect(sendToCrm(application)).rejects.toMatchObject({
      code: "http_409",
      retryable: true,
      outcome: "rejected",
    });
    await sendToCrm(application);

    const [firstOptions, secondOptions] = mocks.fetch.mock.calls.map((call) => call[1]);
    expect(firstOptions.body).toBe(secondOptions.body);
    expect(JSON.parse(firstOptions.body as string).submittedAt).toBe(application.submittedAt);
    expect(JSON.parse(firstOptions.body as string).tracking).toEqual({
      formType: "short-term",
      schemaVersion: "legacy-application.v1",
    });
    expect(firstOptions.headers["X-1stNMB-Nonce"]).not.toBe(
      secondOptions.headers["X-1stNMB-Nonce"],
    );
    for (const options of [firstOptions, secondOptions]) {
      const timestamp = options.headers["X-1stNMB-Timestamp"];
      const nonce = options.headers["X-1stNMB-Nonce"];
      expect(nonce).toMatch(/^[a-f0-9]{48}$/);
      expect(options.headers["X-1stNMB-Signature"]).toBe(
        createHmac("sha256", "test-intake-secret")
          .update(`${timestamp}.${nonce}.${options.body}`)
          .digest("hex"),
      );
    }
  });

  it("does not invent a CRM identity for a historical row without a public reference", async () => {
    await expect(
      sendToCrm({
        applicationId: 99,
        type: "long-term",
        firstName: "Historical",
        lastName: "Borrower",
        email: "historical@example.com",
        phone: "2025550123",
        data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
        publicReference: null,
        submittedAt: "2026-09-01T12:34:56.000Z",
      }),
    ).rejects.toMatchObject({
      code: "mapping_error",
      retryable: false,
      outcome: "rejected",
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [400, "permanent_failed", "http_400"],
    [401, "permanent_failed", "http_401"],
    [409, "failed", "http_409"],
    [429, "failed", "http_429"],
    [500, "ambiguous", "http_500"],
    [503, "permanent_failed", "http_503"],
  ])("classifies CRM HTTP %s without changing submission success", async (status, crmStatus, crmError) => {
    mocks.fetch.mockResolvedValue({ status });
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Status",
      lastName: "Test",
      email: "status@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    });

    expect(response.status).toBe(201);
    expect(mocks.updates).toContainEqual(
      expect.objectContaining({ crmStatus, crmError }),
    );
  });

  it.each([
    "http://crm.test",
    "https://user:pass@crm.test",
    "https://crm.test?secret=bad",
    "https://crm.test#fragment",
  ])("rejects an unsafe CRM base URL without sending credentials: %s", async (baseUrl) => {
    vi.stubEnv("CRM_BASE_URL", baseUrl);
    const response = await postJson("/api/applications", {
      type: "short-term",
      firstName: "Unsafe",
      lastName: "Config",
      email: "unsafe@example.com",
      phone: "2025550123",
      data: { "Loan Amount": "$100,000", "Loan Purpose": "purchase" },
    });
    expect(response.status).toBe(201);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
  });

  it("does not return 500 when CRM bookkeeping fails after delivery", async () => {
    mocks.crmBookkeepingFailures = 1;
    const response = await postJson("/api/hard-money-inquiries", validInquiry);

    expect(response.status).toBe(201);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});