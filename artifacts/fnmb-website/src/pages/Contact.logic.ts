import { type ContactFormData } from "./Contact.schema";

export type SubmitResult = 
  | { type: "success"; reference: string; replayed?: boolean }
  | { type: "honeypot" }
  | { type: "conflict"; message: string }
  | { type: "error"; message: string; is429?: boolean };

export type IdempotencyStatus = "pending" | "unknown" | "failed_safe";

export interface IdempotencyState {
  key: string;
  hash: string;
  status: IdempotencyStatus;
}

export interface IdempotencyStore {
  get(): IdempotencyState | null;
  set(state: IdempotencyState): void;
  clear(): void;
}

export async function hashPayload(payload: any, cryptoSubtle: any): Promise<string> {
  const msgUint8 = new TextEncoder().encode(JSON.stringify(payload));
  const hashBuffer = await cryptoSubtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function processContactSubmission(
  values: ContactFormData,
  isSubmitting: boolean,
  fetchFn: (input: RequestInfo, init?: RequestInit) => Promise<Response>,
  getAttribution: () => any,
  store: IdempotencyStore,
  cryptoSubtle: any,
  generateId: () => string
): Promise<SubmitResult | null> {
  if (isSubmitting) return null;

  if (values.website) {
    return { type: "honeypot" };
  }

  try {
    let attribution;
    try {
      attribution = getAttribution();
    } catch (e) {
      attribution = undefined; // omit optional telemetry
    }

    const payload = {
      name: values.name,
      email: values.email || undefined,
      phone: values.phone || undefined,
      preferredContactMethod: values.preferredContactMethod,
      topic: values.topic,
      message: values.message,
      consent: values.consent,
      attribution
    };

    const hash = await hashPayload(payload, cryptoSubtle);
    let state = store.get();
    
    if (state) {
      if (state.hash !== hash) {
        if (state.status === "failed_safe") {
          // Allowed to issue fresh key only after known not-saved
          state = { key: generateId(), hash, status: "pending" };
          store.set(state);
        } else {
          // changed payload must block locally with actionable reconcile message
          return { type: "error", message: "You have a pending submission with different details. Please check your email for a confirmation, contact our team directly, or restore your original details to retry." };
        }
      } else {
        // Reuse same key for the same payload, but mark as pending for this attempt
        state.status = "pending";
        store.set(state);
      }
    } else {
      state = { key: generateId(), hash, status: "pending" };
      store.set(state);
    }

    const response = await fetchFn("/api/contact-inquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": state.key
      },
      body: JSON.stringify(payload)
    });

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      store.clear();
      return { type: "success", reference: data.reference, replayed: data.replayed };
    }

    const status = response.status;
    
    if (status === 400 || status === 429) {
      store.set({ ...state, status: "failed_safe" });
      if (status === 400) return { type: "error", message: "Please check the form for invalid fields and try again." };
      if (status === 429) return { type: "error", message: "Too many attempts. Please wait a moment before trying again.", is429: true };
    }
    
    if (status === 409) {
      // 409 no auto rotate. Treat as unknown/conflict
      store.set({ ...state, status: "unknown" });
      return { type: "conflict", message: "This request conflicts with a recently submitted inquiry that had different details. If you intended to change details, please start a new application." };
    }
    
    // 5xx or unknown errors -> keep pending/unknown
    store.set({ ...state, status: "unknown" });
    return { type: "error", message: "A network or unexpected error occurred. Please verify your connection and try again." };
  } catch (error: any) {
    let currentState = store.get();
    if (currentState) {
      store.set({ ...currentState, status: "unknown" });
    }
    return { type: "error", message: "A network or unexpected error occurred. Please verify your connection and try again." };
  }
}