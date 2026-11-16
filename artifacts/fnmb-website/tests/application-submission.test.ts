import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import {
  CHANGED_APPLICATION_MESSAGE,
  claimSubmissionGuard,
  createSessionApplicationStore,
  processApplicationSubmission,
  readApplicationAttribution,
  type ApplicationPayload,
  type ApplicationSubmissionState,
  type ApplicationSubmissionStore,
} from "../src/pages/ApplicationSubmission.logic";
import {
  buildShortTermPayload,
  shortTermSchema,
} from "../src/pages/ShortTermApplication";
import {
  buildLongTermPayload,
  longTermPropertySchema,
} from "../src/pages/LongTermApplication";

const cryptoSubtle = webcrypto.subtle as unknown as SubtleCrypto;

function memoryStore(
  initial: ApplicationSubmissionState | null = null,
): ApplicationSubmissionStore & { value: ApplicationSubmissionState | null } {
  return {
    value: initial,
    get() {
      return this.value;
    },
    set(value) {
      this.value = value;
    },
    remember(value) {
      this.value = value;
    },
    clear() {
      this.value = null;
    },
  };
}

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}

const payload: ApplicationPayload = {
  type: "short-term",
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  phone: "8185551212",
  data: {
    "Loan Amount": 250000,
    "Loan Purpose": "purchase",
    "Project Type": "bridge",
    "Closing Timeline": "30days",
  },
};

function response(status: number, body: object = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("calls browser fetch without binding it to the dependencies object", async () => {
  const result = await processApplicationSubmission(payload, {
    store: memoryStore(),
    cryptoSubtle,
    generateKey: () => "browser-fetch-test-key",
    fetchFn: async function (this: unknown) {
      assert.equal(
        this,
        undefined,
        "Native browser fetch rejects an unrelated receiver",
      );
      return response(201, { reference: "FNMB-FETCH-TEST" });
    } as typeof fetch,
  });
  assert.equal(result.type, "success");
});

test("same payload retries after an unknown result with the identical persisted key", async () => {
  const store = memoryStore();
  const keys: string[] = [];
  let calls = 0;
  const fetchFn = async (_input: RequestInfo | URL, init?: RequestInit) => {
    keys.push(new Headers(init?.headers).get("Idempotency-Key") ?? "");
    calls++;
    if (calls === 1) throw new TypeError("network lost after send");
    return response(200, { reference: "APP-123", replayed: true });
  };
  let generated = 0;
  const dependencies = {
    fetchFn: fetchFn as typeof fetch,
    store,
    cryptoSubtle,
    generateKey: () => `application-key-${++generated}`,
  };

  const first = await processApplicationSubmission(payload, dependencies);
  const reloadedStore = memoryStore(store.value);
  const second = await processApplicationSubmission(payload, {
    ...dependencies,
    store: reloadedStore,
  });

  assert.equal(first.type, "error");
  assert.deepEqual(keys, ["application-key-1", "application-key-1"]);
  assert.equal(generated, 1);
  assert.deepEqual(second, {
    type: "success",
    reference: "APP-123",
    replayed: true,
  });
  assert.deepEqual(reloadedStore.value, {
    kind: "receipt",
    hash: (reloadedStore.value as any).hash,
    reference: "APP-123",
  });
  const persisted = JSON.stringify(reloadedStore.value);
  assert.doesNotMatch(persisted, /Ada|Lovelace|ada@example|8185551212|250000/);
});

test("an altered payload is blocked after an unknown result without fetch or key rotation", async () => {
  const store = memoryStore();
  let generated = 0;
  let fetches = 0;
  const dependencies = {
    fetchFn: (async () => {
      fetches++;
      throw new Error("unknown");
    }) as typeof fetch,
    store,
    cryptoSubtle,
    generateKey: () => `application-key-${++generated}`,
  };
  await processApplicationSubmission(payload, dependencies);
  const originalState = store.value;
  const changed = {
    ...payload,
    data: { ...payload.data, "Loan Amount": 300000 },
  };
  const result = await processApplicationSubmission(changed, dependencies);

  assert.deepEqual(result, {
    type: "conflict",
    message: CHANGED_APPLICATION_MESSAGE,
  });
  assert.equal(fetches, 1);
  assert.equal(generated, 1);
  assert.deepEqual(store.value, originalState);
});

test("known validation rejection allows a corrected payload to receive a fresh key", async () => {
  const store = memoryStore();
  const keys: string[] = [];
  let generated = 0;
  const fetchFn = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    keys.push(new Headers(init?.headers).get("Idempotency-Key") ?? "");
    return keys.length === 1
      ? response(400)
      : response(200, { reference: "APP-456" });
  }) as typeof fetch;
  const dependencies = {
    fetchFn,
    store,
    cryptoSubtle,
    generateKey: () => `application-key-${++generated}`,
  };

  await processApplicationSubmission(payload, dependencies);
  const changed = { ...payload, phone: "8185553434" };
  const result = await processApplicationSubmission(changed, dependencies);

  assert.equal(result.type, "success");
  assert.deepEqual(keys, ["application-key-1", "application-key-2"]);
});

test("fresh server conflict, rate-limit, and server-failure outcomes retain safe key status", async () => {
  for (const [status, expectedStatus] of [
    [409, "unknown"],
    [429, "failed-safe"],
    [503, "unknown"],
  ] as const) {
    const store = memoryStore();
    let generated = 0;
    const result = await processApplicationSubmission(payload, {
      fetchFn: (async () => response(status)) as typeof fetch,
      store,
      cryptoSubtle,
      generateKey: () => `application-key-${status}-${++generated}`,
    });

    assert.equal(result.type, status === 409 ? "conflict" : "error");
    assert.equal(store.value?.kind, "attempt");
    assert.equal(
      store.value?.kind === "attempt" ? store.value.status : "",
      expectedStatus,
    );
    assert.equal(
      store.value?.kind === "attempt" ? store.value.key : "",
      `application-key-${status}-1`,
    );
  }
});

test("a later definitive rejection cannot make an earlier unknown attempt safe to rotate", async () => {
  for (const rejectionStatus of [400, 422, 429]) {
    const store = memoryStore();
    let fetches = 0;
    let generated = 0;
    const dependencies = {
      fetchFn: (async () => {
        fetches++;
        if (fetches === 1) throw new TypeError("response lost");
        return response(rejectionStatus);
      }) as typeof fetch,
      store,
      cryptoSubtle,
      generateKey: () => `sticky-key-${rejectionStatus}-${++generated}`,
    };

    await processApplicationSubmission(payload, dependencies);
    await processApplicationSubmission(payload, dependencies);
    assert.equal(
      store.value?.kind === "attempt" ? store.value.status : "",
      "unknown",
    );

    const changed = await processApplicationSubmission(
      { ...payload, phone: "8185559999" },
      dependencies,
    );
    assert.equal(changed.type, "conflict");
    assert.equal(fetches, 2);
    assert.equal(generated, 1);
  }
});

test("a pending attempt restored after reload remains sticky when retry is rejected", async () => {
  const pending = memoryStore();
  let resolveFetch!: (value: Response) => void;
  const firstFetch = new Promise<Response>((resolve) => {
    resolveFetch = resolve;
  });
  const firstSubmission = processApplicationSubmission(payload, {
    fetchFn: (() => firstFetch) as typeof fetch,
    store: pending,
    cryptoSubtle,
    generateKey: () => "persisted-pending-key",
  });

  for (let attempt = 0; attempt < 50 && pending.value === null; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.equal(
    pending.value?.kind === "attempt" ? pending.value.status : "",
    "pending",
  );
  const reloaded = memoryStore(pending.value);
  await processApplicationSubmission(payload, {
    fetchFn: (async () => response(400)) as typeof fetch,
    store: reloaded,
    cryptoSubtle,
    generateKey: () => "must-not-be-generated",
  });
  assert.equal(
    reloaded.value?.kind === "attempt" ? reloaded.value.status : "",
    "unknown",
  );

  resolveFetch(response(503));
  await firstSubmission;
});

test("successful HTTP status without a valid reference remains unknown and retryable with the same key", async () => {
  for (const body of [
    { id: 42 },
    { id: 42, reference: "" },
    { id: 42, reference: "   " },
  ]) {
    const store = memoryStore();
    const keys: string[] = [];
    let generated = 0;
    const result = await processApplicationSubmission(payload, {
      fetchFn: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        keys.push(new Headers(init?.headers).get("Idempotency-Key") ?? "");
        return response(200, body);
      }) as typeof fetch,
      store,
      cryptoSubtle,
      generateKey: () => `malformed-receipt-key-${++generated}`,
    });

    assert.equal(result.type, "error");
    assert.match(
      result.type === "error" ? result.message : "",
      /valid confirmation reference/i,
    );
    assert.equal(
      store.value?.kind === "attempt" ? store.value.status : "",
      "unknown",
    );
    assert.equal(
      store.value?.kind === "attempt" ? store.value.key : "",
      "malformed-receipt-key-1",
    );
    assert.deepEqual(keys, ["malformed-receipt-key-1"]);
    assert.equal(generated, 1);
  }
});

test("missing storage state is normal, while corrupt or unreadable prior state fails closed", async () => {
  const missingStore = createSessionApplicationStore(
    "submission",
    fakeStorage(),
  );
  assert.equal(missingStore.get(), null);

  for (const storage of [
    fakeStorage({ submission: "{not json" }),
    {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
      removeItem: () => {},
    },
  ]) {
    const store = createSessionApplicationStore("submission", storage);
    let fetches = 0;
    const result = await processApplicationSubmission(payload, {
      fetchFn: (async () => {
        fetches++;
        return response(200, { id: 1, reference: "APP-storage" });
      }) as typeof fetch,
      store,
      cryptoSubtle,
      generateKey: () => "must-not-generate-or-send",
    });
    assert.equal(result.type, "error");
    assert.match(
      result.type === "error" ? result.message : "",
      /storage.*unavailable|re-enable browser storage/i,
    );
    assert.equal(fetches, 0);
  }
});

test("an initial durable write failure blocks POST and retains the key only in memory", async () => {
  let fetches = 0;
  let generated = 0;
  const store = createSessionApplicationStore("submission", {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {},
  });
  const dependencies = {
    fetchFn: (async () => {
      fetches++;
      return response(200, { id: 1, reference: "APP-never-sent" });
    }) as typeof fetch,
    store,
    cryptoSubtle,
    generateKey: () => `durable-key-${++generated}`,
  };

  const first = await processApplicationSubmission(payload, dependencies);
  const second = await processApplicationSubmission(payload, dependencies);
  assert.equal(first.type, "error");
  assert.match(
    first.type === "error" ? first.message : "",
    /not sent.*re-enable browser storage/i,
  );
  assert.equal(second.type, "error");
  assert.equal(fetches, 0);
  assert.equal(generated, 1);
  assert.equal(
    store.get()?.kind === "attempt" ? store.get()?.key : "",
    "durable-key-1",
  );
});

test("a post-response durable write failure remains unknown in memory and cannot resubmit", async () => {
  let writes = 0;
  let fetches = 0;
  let generated = 0;
  const storage = fakeStorage();
  const store = createSessionApplicationStore("submission", {
    ...storage,
    setItem(key, value) {
      writes++;
      if (writes > 1) throw new Error("storage became unavailable");
      storage.setItem(key, value);
    },
  });
  const dependencies = {
    fetchFn: (async () => {
      fetches++;
      return response(200, { id: 7, reference: "APP-accepted" });
    }) as typeof fetch,
    store,
    cryptoSubtle,
    generateKey: () => `post-response-key-${++generated}`,
  };

  const first = await processApplicationSubmission(payload, dependencies);
  assert.equal(first.type, "error");
  assert.match(first.type === "error" ? first.message : "", /Do not resubmit/i);
  assert.equal(
    store.get()?.kind === "attempt" ? store.get()?.status : "",
    "unknown",
  );
  assert.equal(
    store.get()?.kind === "attempt" ? store.get()?.key : "",
    "post-response-key-1",
  );

  const second = await processApplicationSubmission(payload, dependencies);
  assert.equal(second.type, "error");
  assert.equal(fetches, 1);
  assert.equal(generated, 1);
});

test("crypto hashing failure returns guidance and never reads storage or posts", async () => {
  let storageReads = 0;
  let fetches = 0;
  const result = await processApplicationSubmission(payload, {
    fetchFn: (async () => {
      fetches++;
      return response(200, { id: 1, reference: "APP-never-sent" });
    }) as typeof fetch,
    store: createSessionApplicationStore("submission", {
      getItem: () => {
        storageReads++;
        return null;
      },
      setItem: () => {},
      removeItem: () => {},
    }),
    cryptoSubtle: {
      digest: async () => {
        throw new Error("crypto unavailable");
      },
    } as unknown as SubtleCrypto,
    generateKey: () => "must-not-generate",
  });

  assert.equal(result.type, "error");
  assert.match(
    result.type === "error" ? result.message : "",
    /Secure submission verification is unavailable/i,
  );
  assert.equal(storageReads, 0);
  assert.equal(fetches, 0);
});

test("a persisted success receipt prevents repeat network submission and blocks altered details", async () => {
  const store = memoryStore();
  let fetches = 0;
  const dependencies = {
    fetchFn: (async () => {
      fetches++;
      return response(200, { reference: "APP-789" });
    }) as typeof fetch,
    store,
    cryptoSubtle,
    generateKey: () => "application-key-receipt",
  };
  await processApplicationSubmission(payload, dependencies);
  const reloadedStore = memoryStore(store.value);
  const replay = await processApplicationSubmission(payload, {
    ...dependencies,
    store: reloadedStore,
  });
  const changed = await processApplicationSubmission(
    { ...payload, data: { ...payload.data, "Loan Purpose": "refinance" } },
    { ...dependencies, store: reloadedStore },
  );

  assert.deepEqual(replay, {
    type: "success",
    reference: "APP-789",
    replayed: true,
  });
  assert.equal(changed.type, "conflict");
  assert.equal(fetches, 1);
});

test("the synchronous submission guard rejects a same-tick second claim", () => {
  const guard = { current: false };
  assert.equal(claimSubmissionGuard(guard), true);
  assert.equal(claimSubmissionGuard(guard), false);
  guard.current = false;
  assert.equal(claimSubmissionGuard(guard), true);
});

test("short-term purpose is required and CRM amount/purpose are normalized", () => {
  const missingPurpose = shortTermSchema.safeParse({
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    phone: "8185551212",
    loanAmount: 250000,
    propertyType: "bridge",
    timeline: "30days",
  });
  assert.equal(missingPurpose.success, false);

  const values = shortTermSchema.parse({
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    phone: "8185551212",
    loanAmount: "250000",
    purpose: "refinance",
    propertyType: "bridge",
    timeline: "30days",
  });
  const built = buildShortTermPayload(values);
  assert.equal(built.data["Loan Amount"], 250000);
  assert.equal(built.data["Loan Purpose"], "refinance");
  assert.equal("Property Address" in built.data, false);
});

test("legacy application payloads include only validated optional first-touch attribution fields", () => {
  const attribution = readApplicationAttribution({
    getItem: () =>
      JSON.stringify({
        landingPath: "/short-term-application",
        utm_source: "google",
        utm_campaign: "spring",
        unknown: "must-not-pass",
        utm_term: 42,
      }),
  });
  assert.deepEqual(attribution, {
    landingPath: "/short-term-application",
    utm_source: "google",
    utm_campaign: "spring",
  });

  const values = shortTermSchema.parse({
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    phone: "8185551212",
    loanAmount: 250000,
    purpose: "purchase",
    propertyType: "bridge",
    timeline: "30days",
  });
  assert.deepEqual(
    buildShortTermPayload(values, attribution).data.Attribution,
    attribution,
  );
  assert.equal("Attribution" in buildShortTermPayload(values).data, false);
});

test("missing, malformed, or inaccessible attribution storage never blocks payload creation", () => {
  assert.equal(readApplicationAttribution({ getItem: () => null }), undefined);
  assert.equal(
    readApplicationAttribution({ getItem: () => "{bad json" }),
    undefined,
  );
  assert.equal(
    readApplicationAttribution({
      getItem: () => {
        throw new Error("storage blocked");
      },
    }),
    undefined,
  );
});

test("long-term requires positive requested amount and maps structured property fields", () => {
  assert.equal(
    longTermPropertySchema.safeParse({
      address: "1 Main Street",
      city: "Los Angeles",
      state: "CA",
      zip: "90001",
      purchasePrice: 500000,
      downPayment: 100000,
      loanAmount: 0,
      purpose: "purchase",
    }).success,
    false,
  );

  const property = longTermPropertySchema.parse({
    address: "1 Main Street",
    city: "Los Angeles",
    state: "CA",
    zip: "90001",
    purchasePrice: 500000,
    downPayment: 100000,
    loanAmount: 400000,
    purpose: "purchase",
  });
  const built = buildLongTermPayload(
    {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      phone: "8185551212",
      ssn: "123-45-6789",
    },
    property,
    { annualIncome: 150000, employer: "Analytical Engines", yearsEmployed: 4 },
    { referrer: "https://example.com/source", utm_medium: "referral" },
  );
  assert.equal(built.data["Loan Amount"], 400000);
  assert.equal(built.data["Loan Purpose"], "purchase");
  assert.equal(built.data["Address Line 1"], "1 Main Street");
  assert.equal(built.data.City, "Los Angeles");
  assert.equal(built.data.State, "CA");
  assert.equal(built.data["Postal Code"], "90001");
  assert.equal(
    built.data["Property Address"],
    "1 Main Street, Los Angeles, CA 90001",
  );
  assert.deepEqual(built.data.Attribution, {
    referrer: "https://example.com/source",
    utm_medium: "referral",
  });
});
