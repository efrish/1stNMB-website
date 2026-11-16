import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");
const pageFiles = readdirSync(resolve(root, "src/pages")).filter((name) => name.endsWith(".tsx"));
const marketing = pageFiles.map((name) => read(`src/pages/${name}`)).join("\n")
  + read("src/components/layout/Navbar.tsx") + read("src/components/layout/Footer.tsx");

test("public copy does not reintroduce retired identity or unsupported claims", () => {
  for (const claim of [
    /First Nationwide Mortgage Bank\b/,
    /Trusted Nationwide Mortgage Lender/i,
    /\$10B\+|50k\+|50,000\+|50 States Served/i,
    /since 1998|25\+|over two decades/i,
    /closes on time, every time|firm pre-approval/i,
    /Approvals in 24 hours|within 2 hours|as little as 10 days|90% LTC/i,
    /competitive rates|always refinance|won't suddenly spike/i,
    /resources of a large national bank/i,
  ]) assert.doesNotMatch(marketing, claim);
});

test("company and individual licenses have distinct attribution and official verification links", () => {
  const footer = read("src/components/layout/Footer.tsx");
  const about = read("src/pages/About.tsx");
  assert.match(footer, /Pacific Inter Capital Investment Solutions, Inc\., doing business as First Nationwide Mortgage Bankers/);
  assert.match(footer, /California DRE Corporation License/);
  assert.match(footer, /NMLS Company ID 327221/);
  assert.match(about, /Edward Frish/);
  assert.match(about, /California DRE Broker License/);
  assert.match(about, /1345213/);
  for (const id of ["01875449", "01252271"]) {
    assert.match(footer, new RegExp(`https://www2\\.dre\\.ca\\.gov/PublicASP/pplinfo\\.asp\\?License_id=${id}`));
  }
  assert.match(footer, /https:\/\/www\.nmlsconsumeraccess\.org\//);
});

test("out-of-state availability remains conditional and general lending disclaimers remain", () => {
  const footer = read("src/components/layout/Footer.tsx");
  assert.match(footer, /mortgage and real-estate financing broker in California/);
  assert.match(footer, /outside California is potentially available only through eligible lending partners/);
  assert.match(footer, /property, lender, state, licensing, and underwriting requirements/);
  assert.match(footer, /underwriting, eligibility, rates, terms, and availability/);
  assert.match(footer, /guarantee of approval or a commitment to lend/);
});

test("calculator retains illustration, sample-rate, excluded-cost and non-offer disclosures", () => {
  const calculator = read("src/components/calculator/MortgageCalculator.tsx");
  for (const wording of [/Illustrative only/, /not a quote, APR disclosure, approval, or commitment/,
    /sample rate is not a current offered rate/, /Taxes, insurance, fees, HOA dues, and other costs vary and may be omitted/]) {
    assert.match(calculator, wording);
  }
});

test("all lending forms retain nearby eligibility and no-commitment disclaimers", () => {
  for (const page of ["HardMoneyInquiry", "ShortTermApplication", "LongTermApplication"]) {
    const content = read(`src/pages/${page}.tsx`);
    assert.match(content, /underwriting, eligibility, lender approval, rates, terms, and availability/i, page);
    assert.match(content, /not an offer or commitment/i, page);
  }
});

test("hard-money consent and investment framing remain present", () => {
  assert.match(read("src/pages/HardMoneyInquiry.tsx"), /\{CONTACT_WORDING\}/);
  assert.match(read("src/content/lendingConsent.ts"), /I consent to being contacted by 1stNMB/);
  const landing = read("src/pages/HardMoneyLoans.tsx");
  assert.match(landing, /Business.Purpose/i);
  assert.match(landing, /investment/i);
  assert.match(landing, /case[- ]by[- ]case/i);
});