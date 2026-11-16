import { californiaBridgeLoans } from "./californiaBridgeLoans";
import { commercialHardMoneyLoans } from "./commercialHardMoneyLoans";
import { constructionRehabilitationDraws } from "./constructionRehabilitationDraws";
import { fixAndFlipFinancing } from "./fixAndFlipFinancing";
import { hardMoneyVsDscr } from "./hardMoneyVsDscr";
import { purchaseLoans } from "./purchaseLoans";
import { refinanceLoans } from "./refinanceLoans";
import { secondPositionSubordinateLiens } from "./secondPositionSubordinateLiens";
import {
  HARD_MONEY_LIEN_NOTE,
  HARD_MONEY_PROPERTY_NOTE,
  HARD_MONEY_REVIEW_NOTE,
  HARD_MONEY_SCOPE_NOTICE,
  type HardMoneyGuide,
  type HardMoneyGuideFaq,
  type HardMoneyGuideSection,
} from "./types";

export type { HardMoneyGuide, HardMoneyGuideFaq, HardMoneyGuideSection };
export {
  HARD_MONEY_LIEN_NOTE,
  HARD_MONEY_PROPERTY_NOTE,
  HARD_MONEY_REVIEW_NOTE,
  HARD_MONEY_SCOPE_NOTICE,
};

export const HARD_MONEY_GUIDES: HardMoneyGuide[] = [
  californiaBridgeLoans,
  fixAndFlipFinancing,
  secondPositionSubordinateLiens,
  commercialHardMoneyLoans,
  constructionRehabilitationDraws,
  purchaseLoans,
  refinanceLoans,
  hardMoneyVsDscr,
];

export const HARD_MONEY_GUIDE_BY_SLUG = Object.fromEntries(
  HARD_MONEY_GUIDES.map((guide) => [guide.slug, guide]),
) as Record<string, HardMoneyGuide>;

export const HARD_MONEY_GUIDE_PATHS = HARD_MONEY_GUIDES.map(
  (guide) => `/hard-money-loans/${guide.slug}`,
);