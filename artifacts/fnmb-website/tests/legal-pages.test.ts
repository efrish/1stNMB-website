import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { getSeoConfigForPath } from "../src/components/SeoManager";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

test("Terms of Use and Accessibility keep the draft notice; Privacy Policy does not", () => {
  const privacy = read("src/pages/PrivacyPolicy.tsx");
  const terms = read("src/pages/TermsOfUse.tsx");
  const access = read("src/pages/Accessibility.tsx");

  const expectedNotice = "Draft Notice:</strong> Draft for owner/legal review";

  assert.ok(!privacy.includes("Draft Notice"), "Privacy policy should not show a draft notice");
  assert.ok(!privacy.includes("not yet approved for publication"), "Privacy policy should not show draft publication language");
  assert.ok(terms.includes(expectedNotice), "Terms of use missing draft notice");
  assert.ok(access.includes(expectedNotice), "Accessibility missing draft notice");

  // Ensure the old literal internal instruction string is entirely removed
  const leakedInstruction = "developmentonlyfutureownerremoveonapproval";
  assert.ok(!privacy.includes(leakedInstruction), "Privacy policy contains instruction leak");
  assert.ok(!terms.includes(leakedInstruction), "Terms of use contains instruction leak");
  assert.ok(!access.includes(leakedInstruction), "Accessibility contains instruction leak");
});

test("Legal pages contain truthful required information without agent instruction leaks", () => {
  const privacy = read("src/pages/PrivacyPolicy.tsx");
  const terms = read("src/pages/TermsOfUse.tsx");
  const access = read("src/pages/Accessibility.tsx");

  // Entity verification
  assert.ok(privacy.includes("Pacific Inter Capital Investment Solutions, Inc."), "Entity name missing");
  assert.ok(terms.includes("Pacific Inter Capital Investment Solutions, Inc."), "Entity name missing");
  assert.ok(access.includes("Pacific Inter Capital Investment Solutions, Inc."), "Entity name missing");

  // Privacy checks for the finalized policy
  assert.ok(privacy.includes("First Nationwide Mortgage Bankers (1stNMB)"), "Missing DBA brand");
  assert.ok(privacy.includes("Effective Date:"), "Missing effective date");
  assert.ok(privacy.includes("December 27, 2026"), "Missing finalized policy date");
  assert.ok(privacy.includes("21900 Burbank Blvd., #205"), "Missing office address");
  assert.ok(privacy.includes("Woodland Hills, CA 91367"), "Missing office city");
  assert.ok(privacy.includes("(818) 371-1665"), "Missing phone number");
  assert.ok(privacy.includes("info@1stnmb.com"), "Missing contact email");
  assert.ok(privacy.includes("https://www.1stnmb.com"), "Missing website URL");
  assert.ok(privacy.includes("California DRE Corporation License #01875449"), "Missing company DRE license");
  assert.ok(privacy.includes("NMLS Company ID #327221"), "Missing company NMLS ID");
  assert.ok(privacy.includes("California DRE Broker License #01252271"), "Missing broker DRE license");
  assert.ok(privacy.includes("NMLS ID #1345213"), "Missing broker NMLS ID");
  assert.ok(privacy.includes("https://www.nmlsconsumeraccess.org/"), "Missing NMLS Consumer Access link");
  assert.ok(privacy.includes("Equal Housing Lender"), "Missing Equal Housing Lender");
  assert.ok(privacy.includes("We do not sell your personal information"), "Missing no-sale statement");
  assert.ok(privacy.includes("Right to opt out of sale or sharing"), "Missing CCPA opt-out right");
  assert.ok(privacy.includes("Right to non-discrimination"), "Missing CCPA non-discrimination right");
  assert.ok(privacy.includes("Gramm-Leach-Bliley Act"), "Missing GLBA notice");
  assert.ok(privacy.includes("Meta Pixel"), "Missing Meta Pixel disclosure");
  assert.ok(privacy.includes("session storage"), "Missing session storage detail");
  assert.ok(!privacy.includes("DFPI"), "Privacy policy should not mention CA DFPI");
  assert.ok(!privacy.includes("Century 21"), "Privacy policy should not mention Century 21");
  assert.ok(!privacy.includes("blanket, unverified"), "Contains instruction leak in Privacy Policy");
  assert.ok(!privacy.includes("automated deletion"), "Should not mention automated deletion");

  // Terms checks
  assert.ok(terms.includes("California DRE Corporation License 01875449"), "Missing DRE License");
  assert.ok(terms.includes("NMLS Company ID 327221"), "Missing NMLS ID");
  assert.ok(terms.includes("business-purpose"), "Missing business-purpose distinction");
  assert.ok(terms.includes("California"), "Missing governing law jurisdiction");
  assert.ok(terms.includes("Rates, terms, and eligibility vary"), "Missing natural rate wording");
  assert.ok(!terms.includes("invented or fixed rates"), "Contains instruction leak in Terms");

  // Accessibility checks
  assert.ok(access.includes("WCAG"), "Missing WCAG reference");
  assert.ok(access.includes("ongoing commitment"), "Missing ongoing commitment statement");
  assert.ok(!access.includes("perfect WCAG claim"), "Contains instruction leak in Accessibility");
});

test("SeoManager handles legal routes properly", () => {
  const routes = ["/privacy-policy", "/terms-of-use", "/accessibility"];
  for (const route of routes) {
    const seo = getSeoConfigForPath(route);
    assert.ok(seo.config.title.includes("1stNMB"), `SEO title for ${route} missing brand`);
    assert.ok(seo.config.description.length > 10, `SEO description for ${route} missing`);
    assert.notEqual(seo.config.robots, "noindex,nofollow", `Legal route ${route} should be indexable by default`);
  }
});

test("Footer correctly links to new legal routes", () => {
  const footer = read("src/components/layout/Footer.tsx");
  assert.ok(footer.includes('href="/privacy-policy"'), "Missing privacy link");
  assert.ok(footer.includes('href="/terms-of-use"'), "Missing terms link");
  assert.ok(footer.includes('href="/accessibility"'), "Missing accessibility link");
  assert.ok(!footer.includes('>Privacy Policy</a>'), "Placeholder anchor tag still exists");
  assert.ok(!footer.includes('>Terms of Service</a>'), "Placeholder anchor tag still exists");
  assert.ok(!footer.includes('>Accessibility</a>'), "Placeholder anchor tag still exists");
});
