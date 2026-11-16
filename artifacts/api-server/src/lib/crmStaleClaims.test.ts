import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock("../routes/applications", () => ({
  claimCrmDelivery: vi.fn(),
  finishCrmDelivery: vi.fn(),
  sendToCrm: vi.fn(),
  sendCrmFailureAlert: vi.fn(),
  CrmDeliveryError: class extends Error {},
}));

vi.mock("@workspace/db", () => ({
  applicationsTable: {
    id: "id",
    crmStatus: "crmStatus",
    crmLastAttemptAt: "crmLastAttemptAt",
  },
  db: {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        state.updates.push(values);
        return {
          where: () => ({
            returning: async () => [{ id: 99 }],
          }),
        };
      },
    }),
  },
}));

import { reconcileStaleCrmClaims } from "./crmRetryJob";

describe("stale CRM claim reconciliation", () => {
  beforeEach(() => {
    state.updates.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-01T12:00:00Z"));
  });

  it("quarantines stale sending rows as ambiguous without calling CRM", async () => {
    const log = { warn: vi.fn(), error: vi.fn(), info: vi.fn() } as any;
    await reconcileStaleCrmClaims(log);

    expect(state.updates).toEqual([
      { crmStatus: "ambiguous", crmError: "claim_stale" },
    ]);
    expect(log.warn).toHaveBeenCalled();
    vi.useRealTimers();
  });
});