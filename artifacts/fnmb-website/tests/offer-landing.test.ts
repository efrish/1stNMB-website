import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDE_OFFERS, DSCR_CONTACT_HREF, COMPANY_PHONE_HREF } from "../src/content/guideOffers";
import { HARD_MONEY_GUIDE_BY_SLUG } from "../src/content/hardMoneyGuides";
import { getSeoConfigForPath } from "../src/seo/routeMetadata";

const root = resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

test("construction and fix-and-flip guides map to offer inquiry links", () => {
  assert.equal(GUIDE_OFFERS["construction-rehabilitation-draws"].href, "/hard-money-inquiry?offer=construction");
  assert.equal(GUIDE_OFFERS["fix-and-flip-financing"].href, "/hard-money-inquiry?offer=fix-and-flip");
  for (const [slug, offer] of Object.entries(GUIDE_OFFERS)) {
    assert.ok(HARD_MONEY_GUIDE_BY_SLUG[slug], `guide exists for ${slug}`);
    assert.equal(offer.ctaLabel, "Request a Loan Review");
    assert.ok(offer.points.some((p) => /non-owner-occupied/.test(p)));
  }
});

test("DSCR page routes to dedicated DSCR inquiry, not hard-money inquiry", () => {
  assert.equal(DSCR_CONTACT_HREF, "/dscr-inquiry");
  const page = read("src/pages/DscrLoans.tsx");
  assert.doesNotMatch(page, /hard-money-inquiry/);
  assert.match(read("src/App.tsx"), /path="\/dscr-loans"/);
  assert.match(read("public/sitemap.xml"), /<loc>https:\/\/www\.1stnmb\.com\/dscr-loans\/<\/loc>/);
  const seo = getSeoConfigForPath("/dscr-loans");
  assert.ok(seo.found);
  assert.equal(seo.config.robots, undefined);
});

test("all website tel links use the company number", () => {
  assert.equal(COMPANY_PHONE_HREF, "tel:+18183711665");
  for (const file of ["src/pages/HardMoneyGuide.tsx", "src/pages/DscrLoans.tsx", "src/pages/Home.tsx", "src/pages/Services.tsx"]) {
    const src = read(file);
    for (const m of src.matchAll(/tel:\+?(\d+)/g)) assert.equal(m[1], "18183711665", file);
  }
  assert.doesNotMatch(read("src/pages/HardMoneyGuide.tsx"), /2025550123/);
});
