/**
 * Tests for CRM send outcome classification.
 *
 * The invariant under test: an error is only "not_delivered" (auto-retryable)
 * when the CRM demonstrably did not accept the lead. Timeouts, 5xx responses,
 * and ambiguous transport errors are "unknown" and must never be auto-retried.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  sendToCrm,
  CrmSendError,
  classifyCrmTransportError,
  isUncertainCrmOutcome,
} from "./crmSend";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  process.env.CRM_WEBHOOK_URL = "https://crm.example.com/webhook";
  process.env.CRM_WEBHOOK_SECRET = "test-secret";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.CRM_WEBHOOK_URL;
  delete process.env.CRM_WEBHOOK_SECRET;
});

async function sendErr(): Promise<CrmSendError> {
  try {
    await sendToCrm(1, "long-term", "A", "B", "a@b.c", "1", {});
  } catch (err) {
    expect(err).toBeInstanceOf(CrmSendError);
    return err as CrmSendError;
  }
  throw new Error("expected sendToCrm to throw");
}

describe("sendToCrm outcome classification", () => {
  it("succeeds on 2xx and sends the idempotency key", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    await sendToCrm(42, "long-term", "A", "B", "a@b.c", "1", {});
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["X-Idempotency-Key"]).toBe("fnmb-application-42");
  });

  it("classifies 4xx rejection as not_delivered (safe to retry)", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => "Unauthorized" });
    const err = await sendErr();
    expect(err.outcome).toBe("not_delivered");
    expect(isUncertainCrmOutcome(err)).toBe(false);
  });

  it("classifies 5xx as unknown (receiver may have persisted before failing)", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => "boom" });
    const err = await sendErr();
    expect(err.outcome).toBe("unknown");
    expect(isUncertainCrmOutcome(err)).toBe(true);
  });

  it("classifies timeout/abort as unknown (POST was dispatched)", async () => {
    const abortErr = new Error("This operation was aborted");
    abortErr.name = "AbortError";
    fetchMock.mockRejectedValue(abortErr);
    const err = await sendErr();
    expect(err.outcome).toBe("unknown");
  });

  it("classifies connection-refused as not_delivered (request never reached the CRM)", async () => {
    const refuse = new TypeError("fetch failed");
    (refuse as any).cause = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    fetchMock.mockRejectedValue(refuse);
    const err = await sendErr();
    expect(err.outcome).toBe("not_delivered");
  });

  it("classifies DNS failure as not_delivered", async () => {
    const dns = new TypeError("fetch failed");
    (dns as any).cause = Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" });
    fetchMock.mockRejectedValue(dns);
    const err = await sendErr();
    expect(err.outcome).toBe("not_delivered");
  });

  it("classifies connection reset / unidentifiable transport errors as unknown", async () => {
    const reset = new TypeError("fetch failed");
    (reset as any).cause = Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
    fetchMock.mockRejectedValue(reset);
    const err = await sendErr();
    expect(err.outcome).toBe("unknown");

    fetchMock.mockRejectedValue(new Error("something odd"));
    const err2 = await sendErr();
    expect(err2.outcome).toBe("unknown");
  });

  it("classifies missing configuration as not_delivered", async () => {
    delete process.env.CRM_WEBHOOK_SECRET;
    const err = await sendErr();
    expect(err.outcome).toBe("not_delivered");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("classifyCrmTransportError / isUncertainCrmOutcome", () => {
  it("treats plain non-CrmSendError errors as uncertain", () => {
    expect(isUncertainCrmOutcome(new Error("who knows"))).toBe(true);
  });

  it("walks nested cause chains for error codes", () => {
    const outer = new TypeError("fetch failed");
    (outer as any).cause = { cause: { code: "EAI_AGAIN" } };
    expect(classifyCrmTransportError(outer)).toBe("not_delivered");
  });
});
