export type HardMoneyGuideSection = {
  heading: string;
  intro: string;
  bullets: string[];
};

export type HardMoneyGuideFaq = {
  question: string;
  answer: string;
};

export type HardMoneyGuide = {
  slug: string;
  h1: string;
  seoTitle: string;
  description: string;
  summary: string[];
  fit: HardMoneyGuideSection;
  reviewed: HardMoneyGuideSection;
  questions: HardMoneyGuideSection;
  process: HardMoneyGuideSection;
  tradeoffs: HardMoneyGuideSection;
  alternatives: HardMoneyGuideSection;
  faqs: HardMoneyGuideFaq[];
  relatedSlugs: string[];
};

export const HARD_MONEY_SCOPE_NOTICE =
  "These guides address business-purpose, non-owner-occupied real estate transactions in California. Owner-occupied and consumer-purpose requests are outside this hub. Investment-property financing outside California is potentially available only through eligible lending partners and remains subject to the property, lender, state, licensing, and underwriting requirements that apply to the transaction.";

export const HARD_MONEY_REVIEW_NOTE =
  "Rate, terms, leverage, collateral, valuation, credit, experience, exit strategy, title, insurance, reserves, draw administration, and documentation depend on the transaction and lender.";

export const HARD_MONEY_LIEN_NOTE =
  "A first-position lien, second-position lien, or other subordinate lien may be considered only case by case, with lien priority, existing debt, title, and lender requirements reviewed for the specific transaction.";

export const HARD_MONEY_PROPERTY_NOTE =
  "Depending on the lender and transaction, eligible property types may include single-family rentals, small multifamily, larger multifamily, mixed-use, and commercial real estate. Owner-occupied property is outside this business-purpose hub.";