export const COMPANY_PHONE_DISPLAY = "(818) 371-1665";
export const COMPANY_PHONE_HREF = "tel:+18183711665";

export type GuideOffer = {
  offer: "construction" | "fix-and-flip";
  eyebrow: string;
  title: string;
  points: string[];
  ctaLabel: string;
  href: string;
};

export const GUIDE_OFFERS: Record<string, GuideOffer> = {
  "construction-rehabilitation-draws": {
    offer: "construction",
    eyebrow: "Construction and rehab financing review",
    title: "Business-purpose construction and rehabilitation financing, reviewed case by case",
    points: [
      "For non-owner-occupied California investment property with a defined business purpose.",
      "Review considers the property, scope of work, budget, draw schedule, contractor information, and exit plan.",
      "Owner-occupied property may be considered only as additional collateral under existing lender rules.",
    ],
    ctaLabel: "Request a Loan Review",
    href: "/hard-money-inquiry?offer=construction",
  },
  "fix-and-flip-financing": {
    offer: "fix-and-flip",
    eyebrow: "Fix-and-flip financing review",
    title: "Business-purpose fix-and-flip financing, reviewed case by case",
    points: [
      "For non-owner-occupied California investment property being purchased, renovated, and resold.",
      "Review considers the purchase, property condition, renovation plan, valuation support, experience, and resale exit.",
      "Owner-occupied property may be considered only as additional collateral under existing lender rules.",
    ],
    ctaLabel: "Request a Loan Review",
    href: "/hard-money-inquiry?offer=fix-and-flip",
  },
};

export const DSCR_COMPARISON_SLUG = "hard-money-vs-dscr";
export const DSCR_PAGE_PATH = "/dscr-loans";
export const DSCR_CONTACT_HREF = "/dscr-inquiry";
