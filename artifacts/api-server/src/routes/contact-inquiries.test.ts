import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

const state = vi.hoisted(() => ({
  records: [] as Array<Record<string, unknown>>,
  insertFailures: 0,
  sendMail: vi.fn(),
  fetch: vi.fn(),
  table: {
    id: "id",
    reference: "reference",
    idempotencyKeyHash: "idempotencyKeyHash",
    payloadHash: "payloadHash",
    name: "name",
    email: "email",
    phone: "phone",
    topic: "topic",
    message: "message",
    preferredContactMethod: "preferredContactMethod",
    consent: "consent",
    consentDetails: "consentDetails",
    attribution: "attribution",
    createdAt: "createdAt",
    crmStatus: "crmStatus",
    crmAttempts: "crmAttempts",
    crmLastAttemptAt: "crmLastAttemptAt",
    crmError: "crmError",
    notificationEmailStatus: "notificationEmailStatus",
    notificationEmailAttempts: "notificationEmailAttempts",
    notificationEmailLastAttemptAt: "notificationEmailLastAttemptAt",
    notificationEmailError: "notificationEmailError",
    borrowerEmailStatus: "borrowerEmailStatus",
    borrowerEmailAttempts: "borrowerEmailAttempts",
    borrowerEmailLastAttemptAt: "borrowerEmailLastAttemptAt",
    borrowerEmailError: "borrowerEmailError",
  },
}));

vi.mock("drizzle-orm", () => ({
  eq: (field: unknown, value: unknown) => ({ kind: "eq", field, value }),
  and: (...conditions: unknown[]) => ({ kind: "and", conditions }),
  or: (...conditions: unknown[]) => ({ kind: "or", conditions }),
  lt: (field: unknown, value: unknown) => ({ kind: "lt", field, value }),
}));

const table = state.table;

function matches(condition: unknown, record: Record<string, unknown>): boolean {
  const value = condition as
    | { kind: "eq" | "lt"; field: string; value: unknown }
    | { kind: "and" | "or"; conditions: unknown[] };
  if (value.kind === "eq") return record[value.field] === value.value;
  if (value.kind === "lt") {
    return new Date(record[value.field] as string | Date).getTime() < new Date(value.value as string | Date).getTime();
  }
  if (value.kind !== "and" && value.kind !== "or") return false;
  const children = value.conditions.map((child: unknown) => matches(child, record));
  return value.kind === "and" ? children.every(Boolean) : children.some(Boolean);
}

vi.mock("@workspace/db", () => ({
  contactInquiriesTable: state.table,
  db: {
    insert: () => ({
      values: (value: Record<string, unknown>) => ({
        returning: async () => {
          if (state.insertFailures > 0) {
            state.insertFailures -= 1;
            throw new Error("database unavailable");
          }
          if (state.records.some((record) => record.idempotencyKeyHash === value.idempotencyKeyHash)) {
            const error = new Error("duplicate idempotency key") as Error & { code: string };
            error.code = "23505";
            throw error;
          }
          const record: Record<string, unknown> = {
            id: state.records.length + 1,
            createdAt: new Date(),
            ...value,
          };
          state.records.push(record);
          return [{ id: record.id, reference: record.reference }];
        },
      }),
    }),
    select: (fields: Record<string, string>) => ({
      from: () => ({
        where: async (condition: unknown) =>
          state.records
            .filter((record) => matches(condition, record))
            .map((record) =>
              Object.fromEntries(
                Object.entries(fields).map(([key, field]) => [key, record[field]]),
              ),
            ),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: unknown) => {
          const execute = async () => {
            const record = state.records.find((candidate) => matches(condition, candidate));
            if (!record) return [];
            Object.assign(record, values);
            return [{ ...record }];
          };
          return {
            returning: async (fields: Record<string, string>) => {
              const [record] = await execute();
              if (!record) return [];
              return [
                Object.fromEntries(
                  Object.entries(fields).map(([key, field]) => [key, record[field]]),
                ),
              ];
            },
            then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
              execute().then(resolve, reject),
          };
        },
      }),
    }),
  },
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({ sendMail: state.sendMail }),
  },
}));

vi.stubGlobal("fetch", state.fetch);

import contactRouter from "./contact-inquiries";
import { resetContactRateLimiter } from "./contact-inquiries";

let server: http.Server;
let port: number;

function postContact(
  body: Record<string, unknown>,
  idempotencyKey = "contact-test-key-1",
): Promise<{ status: number; body: Record<string, unknown>; retryAfter?: string }> {
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/contact-inquiries",
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
          "idempotency-key": idempotencyKey,
        },
      },
      (response) => {
        let result = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (result += chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            body: JSON.parse(result),
            retryAfter: response.headers["retry-after"],
          }),
        );
      },
    );
    request.on("error", reject);
    request.end(payload);
  });
}

const validContact = {
  name: "Ada Contact",
  email: "ada@example.com",
  phone: "(818) 371-1665",
  topic: "general",
  message: "Please contact me.",
  preferredContactMethod: "email",
  consent: true,
  attribution: { utm_source: "test", unexpected: "discarded" },
};

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use((req, _res, next) => {
    (req as any).log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    next();
  });
  app.use(contactRouter);
  server = await new Promise<http.Server>((resolve, reject) => {
    const value = app.listen(0, "127.0.0.1", () => resolve(value));
    value.on("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind test server");
  port = address.port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  state.records.length = 0;
  state.insertFailures = 0;
  state.sendMail.mockReset().mockResolvedValue(undefined);
  state.fetch.mockReset().mockResolvedValue({ ok: true, status: 200 });
  resetContactRateLimiter();
  vi.stubEnv("SMTP_HOST", "smtp.test");
  vi.stubEnv("SMTP_USER", "sender@example.com");
  vi.stubEnv("SMTP_PASS", "not-a-real-password");
  vi.stubEnv("NOTIFICATION_EMAIL", "team@example.com");
  vi.stubEnv("CRM_WEBHOOK_URL", "https://crm.test/contact");
  vi.stubEnv("CRM_CONTACT_WEBHOOK_URL", "https://crm.test/contact");
  vi.stubEnv("CRM_WEBHOOK_SECRET", "test-only-secret");
});

describe("development contact inquiry endpoint", () => {
  it("inserts before independent channel delivery and never returns an internal id", async () => {
    const response = await postContact(validContact);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ message: "Inquiry saved for review" });
    expect(response.body).not.toHaveProperty("id");
    expect(state.records).toHaveLength(1);
    expect(state.records[0]).toMatchObject({
      name: "Ada Contact",
      consent: true,
      notificationEmailStatus: "sent",
      borrowerEmailStatus: "sent",
      crmStatus: "sent",
    });
    expect(state.sendMail).toHaveBeenCalledTimes(2);
    expect(state.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["consent", { ...validContact, consent: false }],
    ["honeypot", { ...validContact, website: "bot" }],
    [
      "phone preference without phone",
      { ...validContact, preferredContactMethod: "phone", phone: undefined },
    ],
  ])("rejects invalid %s before persistence or delivery", async (_name, body) => {
    const response = await postContact(body);
    expect(response.status).toBe(400);
    expect(state.records).toHaveLength(0);
    expect(state.sendMail).not.toHaveBeenCalled();
    expect(state.fetch).not.toHaveBeenCalled();
  });

  it("replays the same payload and conflicts on a changed payload", async () => {
    const first = await postContact(validContact, "contact-replay-key-1");
    const replay = await postContact(validContact, "contact-replay-key-1");
    const conflict = await postContact(
      { ...validContact, topic: "privacy" },
      "contact-replay-key-1",
    );
    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({
      reference: first.body.reference,
      replayed: true,
    });
    expect(conflict.status).toBe(409);
    expect(state.records).toHaveLength(1);
    expect(state.fetch).toHaveBeenCalledTimes(1);
  });

  it("lets the database unique key arbitrate concurrent identical creates", async () => {
    const [first, second] = await Promise.all([
      postContact(validContact, "contact-concurrent-key-1"),
      postContact(validContact, "contact-concurrent-key-1"),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(state.records).toHaveLength(1);
    expect(state.sendMail).toHaveBeenCalledTimes(2);
    expect(state.fetch).toHaveBeenCalledTimes(1);
  });

  it("returns 503 for a database failure before any outbound channel", async () => {
    state.insertFailures = 1;
    const response = await postContact(validContact, "contact-db-failure-1");
    expect(response.status).toBe(503);
    expect(state.sendMail).not.toHaveBeenCalled();
    expect(state.fetch).not.toHaveBeenCalled();
  });

  it("quarantines ambiguous CRM and SMTP outcomes independently", async () => {
    state.fetch.mockResolvedValue({ ok: false, status: 503 });
    state.sendMail.mockRejectedValue(new Error("SMTP result unknown"));
    const response = await postContact(validContact, "contact-failure-key-1");
    expect(response.status).toBe(201);
    expect(state.records[0]).toMatchObject({
      crmStatus: "ambiguous",
      crmError: "http_503",
      notificationEmailStatus: "ambiguous",
      notificationEmailError: "delivery_unknown",
      borrowerEmailStatus: "ambiguous",
      borrowerEmailError: "delivery_unknown",
    });
  });

  it("delivers approved optional contacts without inventing CRM fields", async () => {
    const response = await postContact(
      { ...validContact, phone: undefined },
      "contact-incompatible-crm-key",
    );
    expect(response.status).toBe(201);
    expect(state.records[0]).toMatchObject({
      crmStatus: "sent",
      notificationEmailStatus: "sent",
      borrowerEmailStatus: "sent",
    });
    const request = state.fetch.mock.calls[0]?.[1] as { body: string };
    const body = JSON.parse(request.body);
    expect(body).toMatchObject({ firstName: "Ada", name: "Ada Contact" });
    expect(body).toHaveProperty("lastName", "Contact");
    expect(body).not.toHaveProperty("phone");
    expect(state.sendMail).toHaveBeenCalledTimes(2);
  });

  it("does not send contacts through the legacy loan-only CRM URL", async () => {
    vi.stubEnv("CRM_CONTACT_WEBHOOK_URL", "");
    const response = await postContact(validContact, "contact-crm-not-configured");
    expect(response.status).toBe(201);
    expect(state.records[0]).toMatchObject({
      crmStatus: "skipped",
      crmError: "not_configured",
    });
    expect(state.fetch).not.toHaveBeenCalled();
  });

  it("limits bursts by ingress IP and normalized email without persisting an IP", async () => {
    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(await postContact(validContact, `contact-rate-key-${index}`));
    }
    expect(responses.slice(0, 5).every((result) => result.status === 201)).toBe(true);
    expect(responses[5].status).toBe(429);
    expect(responses[5].retryAfter).toMatch(/^[1-9]\d*$/);
    expect(state.records[0]).not.toHaveProperty("ip");
  });

  it("allows a modest shared-proxy burst while rotating emails", async () => {
    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(
        await postContact(
          { ...validContact, email: `rotating-${index}@example.com` },
          `contact-rotating-email-${index}`,
        ),
      );
    }
    expect(responses.every((result) => result.status === 201)).toBe(true);
  });

  it("caps a rotating-email burst at the generous ingress-IP ceiling", async () => {
    let lastResponse: Awaited<ReturnType<typeof postContact>> | undefined;
    for (let index = 0; index < 101; index += 1) {
      lastResponse = await postContact(
        { ...validContact, email: `ip-ceiling-${index}@example.com` },
        `contact-ip-ceiling-${index}`,
      );
    }
    expect(lastResponse?.status).toBe(429);
    expect(lastResponse?.retryAfter).toMatch(/^[1-9]\d*$/);
  });
});