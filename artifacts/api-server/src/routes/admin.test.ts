import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

const state = vi.hoisted(() => ({
  app: {
    id: 42,
    type: "long-term",
    firstName: "Ada",
    lastName: "Borrower",
    email: "ada@example.com",
    phone: "2025550123",
    data: {},
    publicReference: "FNMB-ADMIN-REFERENCE",
    crmStatus: "failed",
    crmAttempts: 1,
  } as Record<string, unknown>,
  claim: vi.fn(),
  finish: vi.fn(),
  send: vi.fn(),
  releaseSend: null as (() => void) | null,
  CrmDeliveryError: class extends Error {
    readonly outcome = "ambiguous" as const;
    readonly code = "test_error";
    readonly retryable = false;
  },
}));

vi.mock("drizzle-orm", () => ({
  eq: (field: string, value: unknown) => ({ kind: "eq", field, value }),
  desc: (field: string) => ({ kind: "desc", field }),
}));

vi.mock("@workspace/db", () => ({
  applicationsTable: {
    id: "id",
    submittedAt: "submittedAt",
  },
  db: {
    select: () => ({
      from: () => ({
        where: async (condition: unknown) =>
          matchesCondition(condition, state.app) ? [state.app] : [],
        orderBy: async () => [state.app],
      }),
    }),
  },
}));

function matchesCondition(condition: unknown, record: Record<string, unknown>): boolean {
  const candidate = condition as { kind: "eq"; field: string; value: unknown };
  return candidate.kind === "eq" && record[candidate.field] === candidate.value;
}

vi.mock("./applications", () => ({
  CrmDeliveryError: state.CrmDeliveryError,
  claimCrmDelivery: state.claim,
  finishCrmDelivery: state.finish,
  sendToCrm: state.send,
}));

import adminRouter from "./admin";

let server: http.Server;
let port: number;

function postResend(): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/admin/applications/42/resend-crm",
        method: "POST",
        headers: { authorization: "Bearer test-admin" },
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            body: body ? JSON.parse(body) : {},
          });
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

beforeAll(async () => {
  process.env.ADMIN_PASSWORD = "test-admin";
  const app = express();
  app.use((req, _res, next) => {
    (req as any).log = {
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    };
    next();
  });
  app.use(adminRouter);
  server = await new Promise<http.Server>((resolve, reject) => {
    const value = app.listen(0, "127.0.0.1", () => resolve(value));
    value.on("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind test server");
  port = address.port;
});

afterAll(async () => {
  delete process.env.ADMIN_PASSWORD;
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

beforeEach(() => {
  state.app.crmStatus = "failed";
  state.app.crmAttempts = 1;
  state.releaseSend = null;
  state.claim.mockReset().mockImplementation(
    async (
      applicationId: number,
      options: { expectedStatus?: string; expectedAttempts?: number },
    ) => {
      if (
        applicationId !== state.app.id ||
        state.app.crmStatus !== options.expectedStatus ||
        state.app.crmAttempts !== options.expectedAttempts
      ) {
        return null;
      }
      state.app.crmStatus = "sending";
      state.app.crmAttempts = (options.expectedAttempts ?? 0) + 1;
      return { attempt: state.app.crmAttempts, publicReference: "FNMB-ADMIN-REFERENCE" };
    },
  );
  state.send.mockReset().mockResolvedValue(undefined);
  state.finish.mockReset().mockImplementation(
    async (_applicationId: number, _attempt: number, values: { status: string }) => {
      state.app.crmStatus = values.status;
    },
  );
});

describe("admin CRM resend safety", () => {
  it("quarantines a finish failure after CRM accepted instead of reporting sent", async () => {
    state.finish.mockRejectedValueOnce(new Error("database connection lost"));

    const response = await postResend();

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      success: false,
      error: "CRM delivery outcome is unknown",
    });
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.finish.mock.calls[0][2]).toMatchObject({ status: "sent" });
    expect(state.finish.mock.calls[1][2]).toMatchObject({
      status: "ambiguous",
      error: "bookkeeping_unknown",
    });
  });

  it("classifies an untyped transmission failure as ambiguous, not permanent_failed", async () => {
    state.send.mockRejectedValue(new Error("unexpected transport failure"));

    const response = await postResend();

    expect(response.status).toBe(502);
    expect(state.finish).toHaveBeenCalledWith(42, 2, {
      status: "ambiguous",
      error: "delivery_unknown",
    });
  });

  it.each(["sent", "sending", "ambiguous"])("rejects a manual resend from %s without CRM calls", async (status) => {
    state.app.crmStatus = status;

    const response = await postResend();

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(state.claim).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.finish).not.toHaveBeenCalled();
  });

  it("allows only one manual sender while concurrent resends compete for the claim", async () => {
    let sendStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      sendStarted = resolve;
    });
    state.send.mockImplementation(async () => {
      sendStarted();
      await new Promise<void>((resolve) => {
        state.releaseSend = resolve;
      });
    });

    const first = postResend();
    await started;
    const second = await postResend();

    expect(second.status).toBe(409);
    expect(state.send).toHaveBeenCalledTimes(1);

    state.releaseSend?.();
    const firstResponse = await first;
    expect(firstResponse.status).toBe(200);
  });

  it("permits an explicitly skipped legacy row after reconciliation", async () => {
    state.app.crmStatus = "skipped";

    const response = await postResend();

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, crmStatus: "sent" });
    expect(state.claim).toHaveBeenCalledWith(42, {
      expectedAttempts: 1,
      expectedStatus: "skipped",
      manual: true,
    });
  });
});