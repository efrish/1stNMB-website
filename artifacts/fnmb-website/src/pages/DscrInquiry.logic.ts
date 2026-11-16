import type { DscrInquiry, ContactInquiryAttribution } from "@workspace/api-client-react";
import { LENDING_CONSENT_VERSION } from "@/content/lendingConsent";
import type { DscrInquiryParsedData } from "./DscrInquiry.schema";

export const DSCR_IDEMPOTENCY_STORAGE_KEY = "fnmb_dscr_idempotency";

export type DscrSubmitResult =
  | { type: "success"; reference: string; replayed: boolean }
  | { type: "conflict"; message: string }
  | { type: "error"; message: string };

type KeyStorage = Pick<Storage, "getItem" | "setItem">;

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `fnmb-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

/** Returns the stored random key (never PII), creating one only when absent. */
export function loadOrCreateIdempotencyKey(storage: KeyStorage | null | undefined, generate = generateIdempotencyKey): string {
  try {
    const stored = storage?.getItem(DSCR_IDEMPOTENCY_STORAGE_KEY);
    if (stored) return stored;
  } catch { /* Storage may be blocked. */ }
  const key = generate();
  try { storage?.setItem(DSCR_IDEMPOTENCY_STORAGE_KEY, key); } catch { /* Optional. */ }
  return key;
}

/** Only called when the visitor explicitly starts a new inquiry. */
export function rotateIdempotencyKey(storage: KeyStorage | null | undefined, generate = generateIdempotencyKey): string {
  const key = generate();
  try { storage?.setItem(DSCR_IDEMPOTENCY_STORAGE_KEY, key); } catch { /* Optional. */ }
  return key;
}

export function buildDscrPayload(values: DscrInquiryParsedData, attribution?: ContactInquiryAttribution): DscrInquiry {
  const closingTimeline = values.closingTimeline?.trim();
  const notes = values.notes?.trim();
  return {
    firstName: values.firstName,
    lastName: values.lastName,
    email: values.email,
    phone: values.phone,
    propertyAddress: values.propertyAddress,
    propertyType: values.propertyType,
    estimatedValue: Number(values.estimatedValue),
    amountRequested: Number(values.amountRequested),
    existingMortgagesLiens: Number(values.existingMortgagesLiens),
    purpose: values.purpose,
    monthlyRentalIncome: Number(values.monthlyRentalIncome),
    unitCount: Number(values.unitCount),
    rentalIncomeBasis: values.rentalIncomeBasis,
    ...(closingTimeline ? { closingTimeline } : {}),
    ...(notes ? { notes } : {}),
    occupancy: "non-owner-occupied",
    nonOwnerOccupiedConfirmation: values.nonOwnerOccupiedConfirmation,
    contactConsent: values.contactConsent,
    marketingConsent: values.marketingConsent === true,
    consentVersion: LENDING_CONSENT_VERSION,
    ...(values.website ? { website: values.website } : {}),
    ...(attribution ? { attribution } : {}),
  };
}

export async function submitDscr(
  values: DscrInquiryParsedData,
  mutateAsync: (params: { data: DscrInquiry }) => Promise<{ reference?: string; replayed?: boolean }>,
  getAttribution: () => ContactInquiryAttribution | undefined,
): Promise<DscrSubmitResult> {
  try {
    let attribution: ContactInquiryAttribution | undefined;
    try { attribution = getAttribution(); } catch { attribution = undefined; }
    const response = await mutateAsync({ data: buildDscrPayload(values, attribution) });
    if (response?.reference) return { type: "success", reference: response.reference, replayed: response.replayed === true };
    return { type: "error", message: "We could not confirm your inquiry was received. Please try again; your details are still here." };
  } catch (error: unknown) {
    const e = error as { status?: number; response?: { status?: number } } | null;
    const status = e?.status ?? e?.response?.status;
    if (status === 428) return { type: "error", message: "Please refresh the page and review the consent and occupancy acknowledgments before submitting. Marketing is optional; leaving it unchecked is valid. Your entered details have not been cleared. Copy any details you want to keep before reloading." };
    if (status === 409) {
      return { type: "conflict", message: "This submission matches an earlier inquiry from this browser that had different details, so it was not sent again. If you meant to send a separate inquiry, choose Start a new inquiry below, then submit." };
    }
    if (status === 400 || status === 422) return { type: "error", message: "Some details could not be accepted. Please review the highlighted fields and try again." };
    if (status === 429) return { type: "error", message: "Too many attempts in a short time. Please wait a moment, then try again." };
    return { type: "error", message: "We could not reach our servers. Check your connection and try again; your details are still here and will not be sent twice." };
  }
}
