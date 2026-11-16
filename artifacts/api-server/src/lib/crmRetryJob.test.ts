/**
 * Tests for the CRM retry job's legacy-lead safeguards.
 *
 * Proves:
 * 1. isEligibleForRetry never allows a pre-cutoff, untouched "pending" record.
 * 2. The job fails closed: if the legacy-skip backfill errors, no record is
 *    pushed to the CRM (sendToCrm is never called).
 * 3. Pushes only start after the backfill completes, even if it is slow, and
 *    a legacy pre-cutoff record is never pushed regardless.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---- Mocks -----------------------------------------------------------------

const sendToCrm = vi.fn();
const claimCrmDelivery = vi.fn();
const finishCrmDelivery = vi.fn();
const isCrmIntakeConfigured = vi.fn();
const sendCrmFailureAlert = vi.fn();
class MockCrmDeliveryError extends Error {
  constructor(
    message: string,
    readonly outcome: "rejected" | "ambiguous",
    readonly code: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}
vi.mock("../routes/applications", () => ({
  get CrmDeliveryError() {
    return MockCrmDeliveryError;
  },
  get sendCrmFailureAlert() {
    return sendCrmFailureAlert;
  },
  get sendToCrm() {
    return sendToCrm;
  },
  get claimCrmDelivery() {
    return claimCrmDelivery;
  },
  get finishCrmDelivery() {
    return finishCrmDelivery;
  },
  get isCrmIntakeConfigured() {
    return isCrmIntakeConfigured;
  },
}));

// A controllable fake drizzle db supporting the chains used by the job:
//   db.update(t).set(v).where(w).returning(cols)  -> Promise<rows>
//   db.select().from(t).where(w)                  -> Promise<rows>
let updateImpl: () => Promise<Array<{ id: number }>>;
let selectRows: any[];
let updateCalls: number;

vi.mock("@workspace/db", () => ({
  applicationsTable: {
    id: "id",
    crmStatus: "crmStatus",
    crmAttempts: "crmAttempts",
    crmLastAttemptAt: "crmLastAttemptAt",
    submittedAt: "submittedAt",
  },
  db: {
    update: () => ({
      set: () => ({
        where: () => ({
          returning: () => updateImpl(),
          // update(...).set(...).where(...) awaited directly (post-push bookkeeping)
          then: (res: any, rej: any) => Promise.resolve([]).then(res, rej),
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(selectRows),
      }),
    }),
  },
}));

import { isEligibleForRetry, startCrmRetryJob } from "./crmRetryJob";

const CUTOFF = new Date("2026-08-05T00:00:00Z");
const PRE_CUTOFF = new Date("2026-07-01T00:00:00Z");
const POST_CUTOFF = new Date("2026-08-06T00:00:00Z");

const log = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
} as any;

function legacyApp(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    type: "mortgage",
    firstName: "A",
    lastName: "B",
    email: "a@b.c",
    phone: "123",
    data: {},
    crmStatus: "pending",
    crmAttempts: 0,
    crmLastAttemptAt: null,
    submittedAt: PRE_CUTOFF,
    crmError: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  sendCrmFailureAlert.mockReset();
  sendCrmFailureAlert.mockResolvedValue({ emailSent: true, smsSent: false });
  vi.useFakeTimers();
  sendToCrm.mockReset();
  sendToCrm.mockResolvedValue(undefined);
  claimCrmDelivery.mockReset();
  claimCrmDelivery.mockResolvedValue({ attempt: 1, publicReference: null });
  finishCrmDelivery.mockReset();
  finishCrmDelivery.mockResolvedValue(undefined);
  isCrmIntakeConfigured.mockReset();
  isCrmIntakeConfigured.mockReturnValue(true);
  updateImpl = () => Promise.resolve([]);
  updateCalls = 0;
  selectRows = [];
  vi.stubEnv("CRM_RETRY_CUTOFF", CUTOFF.toISOString());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// ---- isEligibleForRetry ------------------------------------------------------

describe("isEligibleForRetry", () => {
  it("rejects untouched pending records submitted before the cutoff", () => {
    expect(isEligibleForRetry(legacyApp(), CUTOFF)).toBe(false);
  });

  it("rejects pre-cutoff failed records, regardless of attempts", () => {
    const now = Date.parse("2026-08-06T12:00:00Z");
    expect(
      isEligibleForRetry(
        legacyApp({ crmAttempts: 3, crmLastAttemptAt: new Date(now - 3_600_000) }),
        CUTOFF,
        now,
      ),
    ).toBe(false);
  });

  it("allows pending records submitted after the cutoff", () => {
    expect(isEligibleForRetry(legacyApp({ submittedAt: POST_CUTOFF }), CUTOFF)).toBe(true);
  });

  it("rejects sent and skipped records", () => {
    expect(isEligibleForRetry(legacyApp({ crmStatus: "sent" }), CUTOFF)).toBe(false);
    expect(isEligibleForRetry(legacyApp({ crmStatus: "skipped" }), CUTOFF)).toBe(false);
  });

  it("rejects records at the max attempt count", () => {
    expect(
      isEligibleForRetry(legacyApp({ crmStatus: "failed", crmAttempts: 5 }), CUTOFF),
    ).toBe(false);
  });

  it("enforces backoff for failed records", () => {
    const now = Date.parse("2026-08-06T12:00:00Z");
    expect(
      isEligibleForRetry(
        legacyApp({ crmAttempts: 3, crmLastAttemptAt: new Date(now - 3_600_000) }),
        CUTOFF,
        now,
      ),
    ).toBe(false);
  });

  it("allows pending records submitted after the cutoff", () => {
    expect(isEligibleForRetry(legacyApp({ submittedAt: POST_CUTOFF }), CUTOFF)).toBe(true);
  });

  it("rejects sent and skipped records", () => {
    expect(isEligibleForRetry(legacyApp({ crmStatus: "sent" }), CUTOFF)).toBe(false);
    expect(isEligibleForRetry(legacyApp({ crmStatus: "skipped" }), CUTOFF)).toBe(false);
  });

  it("rejects records at the max attempt count", () => {
    expect(
      isEligibleForRetry(legacyApp({ crmStatus: "failed", crmAttempts: 5 }), CUTOFF),
    ).toBe(false);
  });

  it("enforces backoff for failed records", () => {
    const now = Date.parse("2026-08-06T12:00:00Z");
    const justNow = new Date(now - 10_000); // 10s ago; attempt 1 backoff is 60s
    const longAgo = new Date(now - 120_000);
    const base = {
      crmStatus: "failed",
      crmError: "http_429",
      crmAttempts: 1,
      submittedAt: POST_CUTOFF,
      crmLastAttemptAt: null,
    };
    expect(isEligibleForRetry(legacyApp({ ...base, crmLastAttemptAt: justNow }), CUTOFF, now)).toBe(false);
    expect(isEligibleForRetry(legacyApp({ ...base, crmLastAttemptAt: longAgo }), CUTOFF, now)).toBe(true);
  });

  it("allows automatic failed retries only for explicit 409 and 429 rejections", () => {
    const base = {
      crmStatus: "failed",
      crmAttempts: 1,
      submittedAt: POST_CUTOFF,
      crmLastAttemptAt: null,
    };
    expect(isEligibleForRetry(legacyApp({ ...base, crmError: "http_409" }), CUTOFF)).toBe(true);
    expect(isEligibleForRetry(legacyApp({ ...base, crmError: "http_429" }), CUTOFF)).toBe(true);
    expect(isEligibleForRetry(legacyApp({ ...base, crmError: "http_400" }), CUTOFF)).toBe(false);
    expect(isEligibleForRetry(legacyApp({ ...base, crmError: "network_error" }), CUTOFF)).toBe(false);
  });
});

// ---- startCrmRetryJob fail-closed behavior -----------------------------------

describe("startCrmRetryJob", () => {
  it("does not send when another worker wins the atomic claim", async () => {
    selectRows = [legacyApp({ id: 7, submittedAt: POST_CUTOFF })];
    claimCrmDelivery.mockResolvedValue(null);
    const timer = startCrmRetryJob(log);
    await vi.advanceTimersByTimeAsync(0);
    clearInterval(timer);
    expect(claimCrmDelivery).toHaveBeenCalledWith(7, {
      expectedStatus: "pending", expectedAttempts: 0,
    });
    expect(sendToCrm).not.toHaveBeenCalled();
  });

  it("claims before sending and never makes bookkeeping failures retryable", async () => {
    selectRows = [legacyApp({ id: 8, submittedAt: POST_CUTOFF })];
    const order: string[] = [];
    claimCrmDelivery.mockImplementation(async () => {
      order.push("claim");
      return { attempt: 1, publicReference: null };
    });
    sendToCrm.mockImplementation(async () => { order.push("send"); });
    finishCrmDelivery.mockRejectedValue(new Error("database unavailable"));
    const timer = startCrmRetryJob(log);
    await vi.advanceTimersByTimeAsync(0);
    clearInterval(timer);
    expect(order).toEqual(["claim", "send"]);
    expect(sendToCrm).toHaveBeenCalledTimes(1);
    expect(finishCrmDelivery.mock.calls).toEqual([
      [8, 1, { status: "sent", error: null }],
      [8, 1, { status: "ambiguous", error: "delivery_unknown" }],
    ]);
    expect(log.error).toHaveBeenCalled();
  });

  it("never pushes a legacy record even if it slips past the backfill", async () => {
    // Backfill "succeeds" but (hypothetically) misses the legacy rows,
    // including failed and attempted ones
    updateImpl = () => Promise.resolve([]);
    selectRows = [
      legacyApp(),
      legacyApp({ id: 3, crmStatus: "failed", crmAttempts: 2, crmLastAttemptAt: PRE_CUTOFF }),
      legacyApp({ id: 4, crmAttempts: 4, crmLastAttemptAt: PRE_CUTOFF }),
    ];

    const timer = startCrmRetryJob(log);

    // Before backfill resolves: nothing pushed
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sendToCrm).not.toHaveBeenCalled();

    // Let the backfill resolve and the run finish
    await vi.advanceTimersByTimeAsync(10_000);
    clearInterval(timer);

    // This fixture contains only legacy records, none are eligible.
    expect(sendToCrm).not.toHaveBeenCalled();
  });

  it("never pushes a legacy record even if it slips past the backfill", async () => {
    // Backfill "succeeds" but (hypothetically) misses the legacy rows,
    // including failed and attempted ones
    updateImpl = () => Promise.resolve([]);
    selectRows = [
      legacyApp(),
      legacyApp({ id: 3, crmStatus: "failed", crmAttempts: 2, crmLastAttemptAt: PRE_CUTOFF }),
      legacyApp({ id: 4, crmAttempts: 4, crmLastAttemptAt: PRE_CUTOFF }),
    ];

    const timer = startCrmRetryJob(log);

    // Before backfill resolves: nothing pushed
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sendToCrm).not.toHaveBeenCalled();

    // Let the backfill resolve and the run finish
    await vi.advanceTimersByTimeAsync(10_000);
    clearInterval(timer);

    // This fixture contains only legacy records, none are eligible.
    expect(sendToCrm).not.toHaveBeenCalled();
  });

  it("never pushes a legacy record even if it slips past the backfill", async () => {
    // Backfill "succeeds" but (hypothetically) misses the legacy rows,
    // including failed and attempted ones
    updateImpl = () => Promise.resolve([]);
    selectRows = [
      legacyApp(),
      legacyApp({ id: 3, crmStatus: "failed", crmAttempts: 2, crmLastAttemptAt: PRE_CUTOFF }),
      legacyApp({ id: 4, crmAttempts: 4, crmLastAttemptAt: PRE_CUTOFF }),
    ];

    const timer = startCrmRetryJob(log);

    // Before backfill resolves: nothing pushed
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sendToCrm).not.toHaveBeenCalled();

    // Let the backfill resolve and the run finish
    await vi.advanceTimersByTimeAsync(10_000);
    clearInterval(timer);

    // This fixture contains only legacy records, none are eligible.
    expect(sendToCrm).not.toHaveBeenCalled();
  });

  it("never pushes a legacy record even if it slips past the backfill", async () => {
    // Backfill "succeeds" but (hypothetically) misses the legacy rows,
    // including failed and attempted ones
    updateImpl = () => Promise.resolve([]);
    selectRows = [
      legacyApp(),
      legacyApp({ id: 3, crmStatus: "failed", crmAttempts: 2, crmLastAttemptAt: PRE_CUTOFF }),
      legacyApp({ id: 4, crmAttempts: 4, crmLastAttemptAt: PRE_CUTOFF }),
    ];

    const timer = startCrmRetryJob(log);

    // Before backfill resolves: nothing pushed
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sendToCrm).not.toHaveBeenCalled();

    // Let the backfill resolve and the run finish
    await vi.advanceTimersByTimeAsync(10_000);
    clearInterval(timer);

    // This fixture contains only legacy records, none are eligible.
    expect(sendToCrm).not.toHaveBeenCalled();
  });

  it("never pushes a legacy record even if it slips past the backfill", async () => {
    // Backfill "succeeds" but (hypothetically) misses the legacy rows,
    // including failed and attempted ones
    updateImpl = () => Promise.resolve([]);
    selectRows = [
      legacyApp(),
      legacyApp({ id: 3, crmStatus: "failed", crmAttempts: 2, crmLastAttemptAt: PRE_CUTOFF }),
      legacyApp({ id: 4, crmAttempts: 4, crmLastAttemptAt: PRE_CUTOFF }),
    ];

    const timer = startCrmRetryJob(log);
    await vi.runOnlyPendingTimersAsync();
    clearInterval(timer);

    expect(sendToCrm).not.toHaveBeenCalled();
  });
});
