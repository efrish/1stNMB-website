// Evidence is recorded from validated form input; transport mapping is explicit.
export const LENDING_CONSENT_VERSION = "lending-inquiry.v1";
export const CONTACT_WORDING = "I consent to being contacted by 1stNMB regarding this loan inquiry.";
export const MARKETING_WORDING = "I would also like to receive optional marketing communications from 1stNMB. This is not required for a loan review.";
export const RENTAL_WORDING = "I confirm this is a business-purpose rental-property request and the subject property is non-owner-occupied, not my residence.";
export const HARD_MONEY_WORDING = "I confirm the subject property is non-owner-occupied and this financing is for a business purpose. Owner-occupied property may only be considered as additional collateral under existing rules.";

export type LoanOffer = "dscr" | "hard-money" | "construction" | "fix-and-flip";

export const EVIDENCE_REVIEW_MESSAGE = "Please refresh the page and review the consent and occupancy acknowledgments before submitting. Marketing is optional; leaving it unchecked is valid. Your entered details have not been cleared.";

export function hasCurrentFormEvidence(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  const v = input as Record<string, unknown>;
  return v.consentVersion === LENDING_CONSENT_VERSION &&
    v.contactConsent === true && v.nonOwnerOccupiedConfirmation === true &&
    v.occupancy === "non-owner-occupied" && typeof v.marketingConsent === "boolean";
}

export function hasSavedEvidence(data: Record<string, unknown>): boolean {
  const facts = data["Lending Offer Facts"] as ReturnType<typeof lendingOfferFacts> | undefined;
  const valid = (v: { wording: string | null; version: string | null; recordedAt: string } | undefined) =>
    !!v && typeof v.wording === "string" && v.wording.length > 0 &&
    v.version === LENDING_CONSENT_VERSION && Number.isFinite(Date.parse(v.recordedAt));
  return !!facts && valid(facts.contactConsent) && valid(facts.occupancy) && valid(facts.marketingConsent) &&
    facts.contactConsent.accepted === true && facts.occupancy.acknowledged === true &&
    facts.occupancy.subject === "non-owner-occupied" && typeof facts.marketingConsent.accepted === "boolean";
}

export function lendingOfferFacts(
  offer: LoanOffer,
  input: { consentVersion?: string; marketingConsent?: boolean; contactConsent: boolean; nonOwnerOccupiedConfirmation: boolean },
  acknowledgedAt: string,
) {
  const versioned = input.consentVersion === LENDING_CONSENT_VERSION;
  return {
    loanOffer: offer,
    // Only associate this exact wording with clients that displayed this version.
    contactConsent: {
      accepted: input.contactConsent === true,
      wording: versioned ? CONTACT_WORDING : null,
      version: versioned ? LENDING_CONSENT_VERSION : null,
      recordedAt: acknowledgedAt,
    },
    marketingConsent: {
      accepted: versioned && input.marketingConsent === true,
      wording: versioned ? MARKETING_WORDING : null,
      version: versioned ? LENDING_CONSENT_VERSION : null,
      recordedAt: acknowledgedAt,
    },
    occupancy: {
      subject: "non-owner-occupied",
      acknowledged: input.nonOwnerOccupiedConfirmation === true,
      wording: versioned ? (offer === "dscr" ? RENTAL_WORDING : HARD_MONEY_WORDING) : null,
      version: versioned ? LENDING_CONSENT_VERSION : null,
      recordedAt: acknowledgedAt,
    },
  };
}

const receiverOffers = {
  dscr: "dscr", construction: "construction",
  "fix-and-flip": "fix_and_flip", "hard-money": "hard_money",
} as const;

/** Receiver extension; omit unsupported/unknown historical evidence, never synthesize it. */
export function buildReceiverOfferFields(data: Record<string, unknown>) {
  const facts = data["Lending Offer Facts"] as ReturnType<typeof lendingOfferFacts> | undefined;
  if (!facts || !Object.hasOwn(receiverOffers, facts.loanOffer)) return {};
  const evidence = (value: { wording: string | null; version: string | null; recordedAt: string }) =>
    typeof value?.wording === "string" && value.wording.length > 0 &&
    typeof value.version === "string" && value.version.length > 0 &&
    typeof value.recordedAt === "string" && Number.isFinite(Date.parse(value.recordedAt));
  return {
    offerClassification: receiverOffers[facts.loanOffer],
    ...(evidence(facts.contactConsent) ? {
      contactPrivacyConsent: {
        acknowledged: facts.contactConsent.accepted === true,
        wording: facts.contactConsent.wording,
        version: facts.contactConsent.version,
        acknowledgedAt: facts.contactConsent.recordedAt,
      },
    } : {}),
    ...(evidence(facts.occupancy) ? {
      nonOwnerOccupiedAcknowledgment: {
        acknowledged: facts.occupancy.acknowledged === true,
        wording: facts.occupancy.wording,
        version: facts.occupancy.version,
        acknowledgedAt: facts.occupancy.recordedAt,
      },
    } : {}),
    ...(evidence(facts.marketingConsent) ? {
      marketingConsent: {
        optedIn: facts.marketingConsent.accepted === true,
        wording: facts.marketingConsent.wording,
        version: facts.marketingConsent.version,
        acknowledgedAt: facts.marketingConsent.recordedAt,
      },
    } : {}),
  };
}

export function receiverAttribution(data: Record<string, unknown>): Record<string, string> {
  const attribution = data.Attribution as Record<string, unknown> | undefined;
  const tracking: Record<string, string> = {};
  // Conservative 200-character transport cap; complete sanitized evidence stays local.
  for (const key of ["landingPath", "referrer"]) {
    if (typeof attribution?.[key] === "string") tracking[key] = attribution[key].slice(0, 200);
  }
  return tracking;
}
