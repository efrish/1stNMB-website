import { parseAttribution, type AttributionData } from "@/components/TrackingProvider";

export type ApplicationPayload = {
  type: "long-term" | "short-term";
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  data: Record<string, string | number | AttributionData>;
};

export type ApplicationSubmissionState =
  | { kind: "attempt"; key: string; hash: string; status: "pending" | "unknown" | "failed-safe" }
  | { kind: "receipt"; hash: string; reference: string };

export interface ApplicationSubmissionStore {
  get(): ApplicationSubmissionState | null;
  set(value: ApplicationSubmissionState): void;
  remember(value: ApplicationSubmissionState): void;
  clear(): void;
}

export type ApplicationSubmissionResult =
  | { type: "success"; reference: string; replayed?: boolean }
  | { type: "conflict"; message: string }
  | { type: "error"; message: string };

export const CHANGED_APPLICATION_MESSAGE =
  "A submission with different details may already have been received. To avoid a duplicate, restore the original details and retry, check for your confirmation, or contact us at (818) 371-1665 before starting over.";
const STORAGE_REQUIRED_MESSAGE =
  "Secure session storage is unavailable. Your application was not sent. Please re-enable browser storage for this site and try again, or call (818) 371-1665.";
const STORAGE_AFTER_RESPONSE_MESSAGE =
  "We could not safely save this submission's status in your browser. Do not resubmit or change the details; please call (818) 371-1665 so we can confirm whether it was received.";
const HASH_UNAVAILABLE_MESSAGE =
  "Secure submission verification is unavailable in this browser. Your application was not sent. Please update or restart your browser and try again, or call (818) 371-1665.";

export function claimSubmissionGuard(guard: { current: boolean }) {
  if (guard.current) return false;
  guard.current = true;
  return true;
}

export function readApplicationAttribution(
  providedStorage?: Pick<Storage, "getItem">,
): AttributionData | undefined {
  let storage = providedStorage;
  if (!storage) {
    if (typeof window === "undefined") return undefined;
    try {
      storage = window.sessionStorage;
    } catch {
      return undefined;
    }
  }

  try {
    return parseAttribution(storage.getItem("fnmb_attribution")) ?? undefined;
  } catch {
    // Attribution is optional telemetry; blocked storage must not block a lead.
    return undefined;
  }
}

export function createSessionApplicationStore(
  storageKey: string,
  providedStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): ApplicationSubmissionStore {
  let volatileState: ApplicationSubmissionState | null = null;
  const storage = () => {
    if (providedStorage) return providedStorage;
    if (typeof window === "undefined") throw new Error("Session storage is unavailable");
    return window.sessionStorage;
  };

  return {
    get() {
      if (volatileState) return volatileState;
      let raw: string | null;
      try {
        raw = storage().getItem(storageKey);
      } catch {
        throw new Error("Session storage could not be read");
      }
      if (raw === null) return null;
      try {
        const value = JSON.parse(raw) as ApplicationSubmissionState;
        if (value?.kind === "receipt" && typeof value.hash === "string" && typeof value.reference === "string") {
          return value;
        }
        if (
          value?.kind === "attempt" &&
          typeof value.key === "string" &&
          value.key.length >= 8 &&
          typeof value.hash === "string" &&
          ["pending", "unknown", "failed-safe"].includes(value.status)
        ) {
          return value;
        }
      } catch {
        throw new Error("Session submission state is corrupt");
      }
      throw new Error("Session submission state is invalid");
    },
    set(value) {
      storage().setItem(storageKey, JSON.stringify(value));
      volatileState = value;
    },
    remember(value) {
      volatileState = value;
    },
    clear() {
      storage().removeItem(storageKey);
      volatileState = null;
    },
  };
}

export async function hashApplicationPayload(payload: ApplicationPayload, cryptoSubtle: SubtleCrypto) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await cryptoSubtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function processApplicationSubmission(
  payload: ApplicationPayload,
  dependencies: {
    fetchFn: typeof fetch;
    store: ApplicationSubmissionStore;
    cryptoSubtle: SubtleCrypto;
    generateKey: () => string;
  },
): Promise<ApplicationSubmissionResult> {
  let hash: string;
  try {
    hash = await hashApplicationPayload(payload, dependencies.cryptoSubtle);
  } catch {
    return { type: "error", message: HASH_UNAVAILABLE_MESSAGE };
  }

  let state: ApplicationSubmissionState | null;
  try {
    state = dependencies.store.get();
  } catch {
    return { type: "error", message: STORAGE_REQUIRED_MESSAGE };
  }

  if (state?.kind === "receipt") {
    if (state.hash === hash) return { type: "success", reference: state.reference, replayed: true };
    return { type: "conflict", message: CHANGED_APPLICATION_MESSAGE };
  }

  if (state && state.hash !== hash) {
    if (state.status !== "failed-safe") {
      return { type: "conflict", message: CHANGED_APPLICATION_MESSAGE };
    }
    state = null;
  }

  // A persisted pending attempt may have reached the server before the page
  // closed, and an unknown attempt explicitly has an indeterminate outcome.
  // A later rejection cannot prove that the earlier attempt was not saved.
  const hasPriorUncertainAttempt =
    state?.kind === "attempt" && (state.status === "pending" || state.status === "unknown");
  const attempt: Extract<ApplicationSubmissionState, { kind: "attempt" }> = state ?? {
    kind: "attempt",
    key: dependencies.generateKey(),
    hash,
    status: "pending",
  };
  try {
    dependencies.store.set({ ...attempt, status: "pending" });
  } catch {
    dependencies.store.remember(attempt);
    return { type: "error", message: STORAGE_REQUIRED_MESSAGE };
  }

  const persistAfterResponse = (
    nextState: ApplicationSubmissionState,
  ): ApplicationSubmissionResult | null => {
    try {
      dependencies.store.set(nextState);
      return null;
    } catch {
      dependencies.store.remember({ ...attempt, status: "unknown" });
      return { type: "error", message: STORAGE_AFTER_RESPONSE_MESSAGE };
    }
  };

  try {
    // Native browser fetch must not receive the dependencies object as `this`.
    const { fetchFn } = dependencies;
    const response = await fetchFn("/api/applications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": attempt.key,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const body = await response.json().catch(() => ({}));
      const reference = typeof body.reference === "string" ? body.reference.trim() : "";
      if (!reference) {
        const persistenceError = persistAfterResponse({ ...attempt, status: "unknown" });
        if (persistenceError) return persistenceError;
        return {
          type: "error",
          message: "The server response did not include a valid confirmation reference. Keep these details unchanged and retry, or call (818) 371-1665 before starting over.",
        };
      }
      const persistenceError = persistAfterResponse({ kind: "receipt", hash, reference });
      if (persistenceError) return persistenceError;
      return { type: "success", reference, replayed: body.replayed === true };
    }

    if (response.status === 400 || response.status === 422 || response.status === 429) {
      const persistenceError = persistAfterResponse({
        ...attempt,
        status: hasPriorUncertainAttempt ? "unknown" : "failed-safe",
      });
      if (persistenceError) return persistenceError;
      return {
        type: "error",
        message:
          response.status === 429
            ? "Too many attempts. Please wait a moment and retry."
            : "Please check the form for invalid fields and try again.",
      };
    }

    const persistenceError = persistAfterResponse({ ...attempt, status: "unknown" });
    if (persistenceError) return persistenceError;
    if (response.status === 409) {
      return { type: "conflict", message: CHANGED_APPLICATION_MESSAGE };
    }
    return {
      type: "error",
      message: "We could not confirm whether your application was received. Keep these details unchanged and retry, or call (818) 371-1665 before starting over.",
    };
  } catch {
    const persistenceError = persistAfterResponse({ ...attempt, status: "unknown" });
    if (persistenceError) return persistenceError;
    return {
      type: "error",
      message: "We could not confirm whether your application was received. Keep these details unchanged and retry, or call (818) 371-1665 before starting over.",
    };
  }
}