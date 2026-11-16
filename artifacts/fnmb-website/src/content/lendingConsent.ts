// Mirrors artifacts/api-server/src/lib/lendingOfferFacts.ts exactly.
// The server associates these strings with LENDING_CONSENT_VERSION, so any
// wording change must ship on both sides with a new version.
export const LENDING_CONSENT_VERSION = "lending-inquiry.v1" as const;
export const CONTACT_WORDING = "I consent to being contacted by 1stNMB regarding this loan inquiry.";
export const MARKETING_WORDING = "I would also like to receive optional marketing communications from 1stNMB. This is not required for a loan review.";
export const RENTAL_WORDING = "I confirm this is a business-purpose rental-property request and the subject property is non-owner-occupied, not my residence.";
export const HARD_MONEY_WORDING = "I confirm the subject property is non-owner-occupied and this financing is for a business purpose. Owner-occupied property may only be considered as additional collateral under existing rules.";
