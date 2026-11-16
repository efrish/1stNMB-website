import { beforeEach, describe, expect, it, vi } from "vitest";

type DeliveryRow = {
  id: number;
  crmStatus: string;
  crmAttempts: number;
  crmError: string | null;
  publicReference: string | null;
};

const state = vi.hoisted(() => ({
  rows: [] as DeliveryRow[],
  updates: [] as Array<Record<string, unknown>>,
}));

/**
 * Keep this mock deliberately close to the conditional SQL used by the
 * implementation.  A mock that returns a row for every `where()` call can
 * make an unsafe non-atomic claim look safe.
 */
vi.mock("drizzle-orm", () => {
  return {
    eq: (field: string, value: unknown) => ({ kind: "eq", field, value }),
    and: (...conditions: unknown[]) => ({ kind: "and", conditions }),
    or: (...conditions: unknown[]) => ({ kind: "or", conditions }),
  };
});

vi.mock("@workspace/db", () => ({
  applicationsTable: {
    id: "id",
    crmStatus: "crmStatus",
    crmAttempts: "crmAttempts",
    crmLastAttemptAt: "crmLastAttemptAt",
    crmError: "crmError",
    publicReference: "publicReference",
  },
  db: {
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: unknown) => {
          const execute = () => {
            state.updates.push(values);
            const row = state.rows.find((candidate) => matchesCondition(condition, candidate));
            if (!row) return [];
            Object.assign(row, values);
            return [{ id: row.id, attempt: row.crmAttempts, publicReference: row.publicReference }];
          };

          return {
            returning: async (_fields: Record<string, unknown>) => {
              const [row] = execute();
              if (!row) return [];
              return values.crmStatus === "sending"
                ? [{ attempt: row.attempt, publicReference: row.publicReference }]
                : [{ id: row.id }];
            },
            then: (
              resolve: (value: unknown) => unknown,
              reject?: (error: unknown) => unknown,
            ) => Promise.resolve(execute()).then(resolve, reject),
          };
        },
      }),
    }),
  },
}));

function matchesCondition(condition: unknown, row: DeliveryRow): boolean {
  const candidate = condition as
    | { kind: "eq"; field: keyof DeliveryRow; value: unknown }
    | { kind: "and" | "or"; conditions: unknown[] };
  if (candidate.kind === "eq") return row[candidate.field] === candidate.value;
  const children = candidate.conditions.map((child) => matchesCondition(child, row));
  return candidate.kind === "and" ? children.every(Boolean) : children.some(Boolean);
}

import { claimCrmDelivery, finishCrmDelivery } from "../routes/applications";

function setRow(overrides: Partial<DeliveryRow> = {}): void {
  state.rows = [
    {
      id: 10,
      crmStatus: "pending",
      crmAttempts: 0,
      crmError: null,
      publicReference: "FNMB-TEST-REFERENCE",
      ...overrides,
    },
  ];
}

describe("CRM delivery atomic claims", () => {
  beforeEach(() => {
    setRow();
    state.updates.length = 0;
  });

  it("allows only one initial claimant when initial, retry, and admin race", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const sendWithClaim = async (
      options: Parameters<typeof claimCrmDelivery>[1],
    ): Promise<void> => {
      const claim = await claimCrmDelivery(10, options);
      if (!claim) return;
      await send();
      await finishCrmDelivery(10, claim.attempt, { status: "sent", error: null });
    };

    await Promise.all([
      sendWithClaim({ expectedStatus: "pending", expectedAttempts: 0 }),
      // A retry worker may have read the same pending snapshot before the
      // initial request claimed it. It must use the same conditional boundary.
      sendWithClaim({ expectedStatus: "pending", expectedAttempts: 0 }),
      sendWithClaim({ manual: true, expectedAttempts: 0 }),
    ]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(state.rows[0]).toMatchObject({ crmStatus: "sent", crmAttempts: 1 });
    expect(state.updates).toHaveLength(4);
  });

  it("allows only one retry/admin claimant for the same failed attempt", async () => {
    setRow({ crmStatus: "failed", crmAttempts: 1 });

    const [retry, admin] = await Promise.all([
      claimCrmDelivery(10, { expectedStatus: "failed", expectedAttempts: 1 }),
      claimCrmDelivery(10, {
        manual: true,
        expectedStatus: "failed",
        expectedAttempts: 1,
      }),
    ]);

    expect([retry, admin].filter(Boolean)).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ crmStatus: "sending", crmAttempts: 2 });
  });

  it("uses the expected failed-attempt version for retry claims", async () => {
    setRow({ crmStatus: "failed", crmAttempts: 1 });

    const claim = await claimCrmDelivery(10, {
      expectedStatus: "failed",
      expectedAttempts: 1,
    });

    expect(claim).toMatchObject({ attempt: 2 });
    expect(state.rows[0]).toMatchObject({ crmStatus: "sending", crmAttempts: 2 });
  });

  it("rejects a stale completion after another process fences the claim", async () => {
    setRow({ crmStatus: "sending", crmAttempts: 3 });

    // Stale-claim reconciliation quarantines the unknown outcome. The sender
    // that eventually returns must not overwrite that quarantine.
    state.rows[0].crmStatus = "ambiguous";
    state.rows[0].crmError = "claim_stale";

    await expect(
      finishCrmDelivery(10, 3, { status: "sent", error: null }),
    ).rejects.toThrow("CRM delivery fence lost");
    expect(state.rows[0]).toMatchObject({
      crmStatus: "ambiguous",
      crmAttempts: 3,
      crmError: "claim_stale",
    });
  });

  it("does not claim a row whose expected status or attempt is stale", async () => {
    setRow({ crmStatus: "failed", crmAttempts: 2 });

    const claim = await claimCrmDelivery(10, {
      expectedStatus: "failed",
      expectedAttempts: 1,
    });

    expect(claim).toBeNull();
    expect(state.rows[0]).toMatchObject({ crmStatus: "failed", crmAttempts: 2 });
  });
});