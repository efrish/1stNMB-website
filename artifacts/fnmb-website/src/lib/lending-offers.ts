import { parseAttribution, updateAttribution } from "../components/TrackingProvider";

export const lendingOffers = {
  dscr: "DSCR rental-property purchase/refinance",
  construction: "Business-purpose construction financing",
  "fix-and-flip": "Fix-and-flip acquisition/rehab financing",
} as const;
export type LendingOffer = keyof typeof lendingOffers;

export function getLendingOffer(search: string): LendingOffer | undefined {
  const value = new URLSearchParams(search).get("offer");
  return value && Object.hasOwn(lendingOffers, value) ? value as LendingOffer : undefined;
}

// Preserve the selected offer in existing CRM/email fields, independently of UTMs.
export function withOfferContext(text: string, offer: LendingOffer | undefined): string {
  return offer ? `[Loan review: ${lendingOffers[offer]}]\n${text}` : text;
}

export function readLendingAttribution() {
  let stored: string | null = null;
  try { stored = sessionStorage.getItem("fnmb_attribution"); } catch { /* Optional storage. */ }
  return updateAttribution(parseAttribution(stored), window.location.href, document.referrer);
}
