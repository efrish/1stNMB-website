import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { getSeoConfigForPath } from "../src/components/SeoManager";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

test("Legal pages contain required draft notice (Draft Notice: Draft for owner/legal review)", () => {
  const privacy = read("src/pages/PrivacyPolicy.tsx");
  const terms = read("src/pages/TermsOfUse.tsx");
  const access = read("src/pages/Accessibility.tsx");

  const expectedNotice = "Draft Notice:</strong> Draft for owner/legal review";
  
  assert.ok(privacy.includes(expectedNotice), "Privacy policy missing draft notice");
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

  // Privacy checks
  assert.ok(!privacy.includes("We do not sell your personal information"), "Should not make unverified claims about selling");
  assert.ok(privacy.includes("right to opt-out of the sale or sharing"), "Should describe CCPA opt-out rights instead of blanket claims");
  assert.ok(privacy.includes("right to non-discrimination"), "Missing CCPA non-discrimination right");
  assert.ok(!privacy.includes("blanket, unverified"), "Contains instruction leak in Privacy Policy");
  assert.ok(!privacy.includes("automated deletion"), "Should not mention automated deletion");
  assert.ok(privacy.includes("sessionStorage"), "Missing sessionStorage detail");
  assert.ok(privacy.includes("avoid including sensitive personal information in URL query parameters"), "Should specify avoiding sensitive params instead of categorical guarantees");
  assert.ok(privacy.includes("legal and regulatory requirements"), "Should mention factors for retention");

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
