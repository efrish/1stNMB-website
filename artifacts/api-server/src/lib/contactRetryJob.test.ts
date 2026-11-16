import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  class TestCrmDeliveryError extends Error {
    readonly outcome: "rejected" | "ambiguous";
    readonly code: string;
    readonly retryable: boolean;

    constructor(outcome: "rejected" | "ambiguous", code: string, retryable: boolean) {
      super(code);
      this.outcome = outcome;
      this.code = code;
      this.retryable = retryable;
    }
  }
  return {
    rows: [] as Array<Record<string, unknown>>,
    claim: vi.fn(),
    finish: vi.fn(),
    send: vi.fn(),
    quarantine: vi.fn(),
    TestCrmDeliveryError,
    table: {
      id: "id",
      crmStatus: "crmStatus",
      crmAttempts: "crmAttempts",
      crmLastAttemptAt: "crmLastAttemptAt",
      crmError: "crmError",
    },
  };
});

const TestCrmDeliveryError = state.TestCrmDeliveryError;

vi.mock("drizzle-orm", () => ({
  eq: (field: unknown, value: unknown) => ({ kind: "eq", field, value }),
  and: (...conditions: unknown[]) => ({ kind: "and", conditions }),
  or: (...conditions: unknown[]) => ({ kind: "or", conditions }),
  lt: (field: unknown, value: unknown) => ({ kind: "lt", field, value }),
}));

vi.mock("@workspace/db", () => ({
  contactInquiriesTable: state.table,
  db: {
    select: () => ({
      from: () => ({
        where: async () => state.rows,
      }),
    }),
  },
}));

vi.mock("./contactDelivery", () => ({
  ContactCrmDeliveryError: state.TestCrmDeliveryError,
  contactCrmRetryPolicy: {
    maxAttempts: 5,
    backoffMs: [0, 60_000, 300_000, 900_000, 1_800_000],
  },
  claimContactDelivery: state.claim,
  finishContactDelivery: state.finish,
  sendContactToCrm: state.send,
  quarantineStaleContactClaims: state.quarantine,
}));

import { isEligibleForContactRetry, startContactRetryJob } from "./contactRetryJob";

const log = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
} as any;

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    reference: "FNMB-C-RETRY-1",
    name: "Test",
    email: "test@example.com",
    phone: null,
    topic: "general",
    message: "hello",
    preferredContactMethod: "email",
    consent: true,
    consentDetails: {},
    attribution: null,
    crmStatus: "failed",
    crmAttempts: 1,
    crmLastAttemptAt: new Date(Date.now() - 120_000),
      crmError: "http_429",
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  state.rows = [];
  state.claim.mockReset().mockResolvedValue({ attempt: 2, reference: "FNMB-C-RETRY-1" });
  state.finish.mockReset().mockResolvedValue(undefined);
  state.send.mockReset().mockResolvedValue(undefined);
  state.quarantine.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("contact retry eligibility", () => {
  it("only allows failed CRM rows after bounded backoff", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(
      isEligibleForContactRetry({
        crmStatus: "failed",
        crmAttempts: 1,
        crmLastAttemptAt: new Date(now - 30_000),
        crmError: "http_429",
      }, now),
    ).toBe(false);
    expect(
      isEligibleForContactRetry({
        crmStatus: "failed",
        crmAttempts: 1,
        crmLastAttemptAt: new Date(now - 120_000),
        crmError: "http_429",
      }, now),
    ).toBe(true);
    expect(
      isEligibleForContactRetry({
        crmStatus: "ambiguous",
        crmAttempts: 1,
        crmLastAttemptAt: new Date(now - 120_000),
        crmError: "network_error",
      }, now),
    ).toBe(false);
    expect(
      isEligibleForContactRetry({
        crmStatus: "pending",
        crmAttempts: 0,
        crmLastAttemptAt: null,
        crmError: null,
      }, now),
    ).toBe(false);
    expect(
      isEligibleForContactRetry({
        crmStatus: "failed",
        crmAttempts: 1,
        crmLastAttemptAt: new Date(now - 120_000),
        crmError: "http_503",
      }, now),
    ).toBe(false);
    expect(
      isEligibleForContactRetry({
        crmStatus: "failed",
        crmAttempts: 1,
        crmLastAttemptAt: new Date(now - 120_000),
        crmError: "delivery_unknown",
      }, now),
    ).toBe(false);
  });
});

describe("contact retry worker", () => {
  it("retries only explicit CRM 429 rejection and fences completion", async () => {
    state.rows = [row()];
    state.send.mockRejectedValue(new TestCrmDeliveryError("rejected", "http_429", true));

    const timer = startContactRetryJob(log);
    await vi.runOnlyPendingTimersAsync();
    clearInterval(timer);

    expect(state.claim).toHaveBeenCalledWith(1, "crm", {
      expectedStatus: "failed",
      expectedAttempts: 1,
      expectedErrorCategory: "http_429",
    });
    expect(state.send).toHaveBeenCalled();
    expect(state.finish).toHaveBeenCalledWith(1, "crm", 2, {
      status: "failed",
      errorCategory: "http_429",
    });
  });

  it("never retries an ambiguous CRM outcome", async () => {
    state.rows = [row({ crmStatus: "ambiguous" })];
    const timer = startContactRetryJob(log);
    await vi.runOnlyPendingTimersAsync();
    clearInterval(timer);
    expect(state.claim).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
  });

  it("quarantines an unexpected CRM throw as ambiguous", async () => {
    state.rows = [row()];
    state.send.mockRejectedValue(new Error("unexpected adapter failure"));

    const timer = startContactRetryJob(log);
    await vi.runOnlyPendingTimersAsync();
    clearInterval(timer);

    expect(state.finish).toHaveBeenCalledWith(1, "crm", 2, {
      status: "ambiguous",
      errorCategory: "delivery_unknown",
    });
  });
});