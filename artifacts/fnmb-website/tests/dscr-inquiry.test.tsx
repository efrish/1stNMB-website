import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { dscrInquirySchema } from "../src/pages/DscrInquiry.schema";
import { buildDscrPayload, loadOrCreateIdempotencyKey, rotateIdempotencyKey, submitDscr, DSCR_IDEMPOTENCY_STORAGE_KEY } from "../src/pages/DscrInquiry.logic";
import * as consent from "../src/content/lendingConsent";
import { getSeoConfigForPath } from "../src/components/SeoManager";
import { DSCR_CONTACT_HREF } from "../src/content/guideOffers";
import DscrInquiryPage from "../src/pages/DscrInquiry";

const valid = {
  firstName: "Marisol", lastName: "Arredondo", email: "marisol@example.com", phone: "(818) 555-0142",
  purpose: "Refinance", amountRequested: "412500", propertyAddress: "1840 Hillhurst Ave, Los Angeles, CA 90027",
  propertyType: "Duplex", estimatedValue: "735000", existingMortgagesLiens: "0", monthlyRentalIncome: "5850",
  unitCount: "2", rentalIncomeBasis: "current-lease", closingTimeline: "", notes: "",
  nonOwnerOccupiedConfirmation: true, contactConsent: true, marketingConsent: false, website: "",
};

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), map };
}

test("consent wording matches the server source exactly", () => {
  const src = readFileSync(new URL("../../api-server/src/lib/lendingOfferFacts.ts", import.meta.url), "utf8");
  const read = (name: string) => src.match(new RegExp(`${name} = "([^"]+)"`))?.[1];
  assert.equal(consent.LENDING_CONSENT_VERSION, read("LENDING_CONSENT_VERSION"));
  assert.equal(consent.CONTACT_WORDING, read("CONTACT_WORDING"));
  assert.equal(consent.MARKETING_WORDING, read("MARKETING_WORDING"));
  assert.equal(consent.RENTAL_WORDING, read("RENTAL_WORDING"));
  assert.equal(consent.HARD_MONEY_WORDING, read("HARD_MONEY_WORDING"));
});

test("schema accepts valid data and coerces numbers", () => {
  const r = dscrInquirySchema.safeParse(valid);
  assert.ok(r.success);
  assert.equal(r.data.unitCount, 2);
  assert.equal(r.data.monthlyRentalIncome, 5850);
});

test("schema rejects missing acknowledgments, bad units, negative rent", () => {
  for (const patch of [
    { contactConsent: false }, { nonOwnerOccupiedConfirmation: false }, { unitCount: "1.5" }, { unitCount: "0" },
    { monthlyRentalIncome: "-1" }, { rentalIncomeBasis: undefined }, { amountRequested: "0" }, { phone: "555" },
  ]) assert.equal(dscrInquirySchema.safeParse({ ...valid, ...patch }).success, false, JSON.stringify(patch));
  assert.ok(dscrInquirySchema.safeParse({ ...valid, monthlyRentalIncome: "0" }).success);
});

test("payload matches DscrInquiry shape with version and default-off marketing", () => {
  const parsed = dscrInquirySchema.parse(valid);
  const p = buildDscrPayload(parsed, { utm_source: "google" });
  assert.equal(p.consentVersion, "lending-inquiry.v1");
  assert.equal(p.occupancy, "non-owner-occupied");
  assert.equal(p.marketingConsent, false);
  assert.equal(p.closingTimeline, undefined);
  assert.deepEqual(p.attribution, { utm_source: "google" });
  assert.equal("website" in p, false);
});

test("blank rental income and lien balances are not silently invented as zero", () => {
  assert.equal(dscrInquirySchema.safeParse({ ...valid, monthlyRentalIncome: "" }).success, false);
  assert.equal(dscrInquirySchema.safeParse({ ...valid, existingMortgagesLiens: "" }).success, false);
  assert.equal(dscrInquirySchema.safeParse({ ...valid, monthlyRentalIncome: "0", existingMortgagesLiens: "0" }).success, true);
  const hardMoney = readFileSync(new URL("../src/pages/HardMoneyInquiry.tsx", import.meta.url), "utf8");
  assert.ok(hardMoney.includes('href="tel:+18183711665"'));
});

test("idempotency key persists, stores only a random key, rotates only explicitly", () => {
  const s = memoryStorage();
  const k1 = loadOrCreateIdempotencyKey(s, () => "key-a");
  assert.equal(loadOrCreateIdempotencyKey(s, () => "key-b"), k1);
  assert.deepEqual([...s.map.keys()], [DSCR_IDEMPOTENCY_STORAGE_KEY]);
  assert.equal(rotateIdempotencyKey(s, () => "key-c"), "key-c");
  assert.equal(loadOrCreateIdempotencyKey(null, () => "mem"), "mem");
});

test("submission maps success, 409 conflict and network errors (mocked)", async () => {
  const parsed = dscrInquirySchema.parse(valid);
  let sent: unknown;
  const ok = await submitDscr(parsed, async ({ data }) => { sent = data; return { reference: "DSCR-7Q2K" }; }, () => undefined);
  assert.deepEqual(ok, { type: "success", reference: "DSCR-7Q2K", replayed: false });
  assert.ok(sent);
  const conflict = await submitDscr(parsed, async () => { throw { status: 409 }; }, () => undefined);
  assert.equal(conflict.type, "conflict");
  const net = await submitDscr(parsed, async () => { throw new TypeError("fetch failed"); }, () => undefined);
  assert.equal(net.type, "error");
  const before = JSON.stringify(parsed);
  const evidence = await submitDscr(parsed, async () => { throw { status: 428 }; }, () => undefined);
  assert.equal(evidence.type, "error");
  assert.match(evidence.type === "error" ? evidence.message : "", /refresh.*review/);
  assert.match(evidence.type === "error" ? evidence.message : "", /Marketing is optional/);
  assert.equal(JSON.stringify(parsed), before);
});

test("page renders form, unchecked marketing, no browser storage required", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Router ssrPath="/dscr-inquiry"><DscrInquiryPage /></Router>
    </QueryClientProvider>,
  );
  assert.match(html, /name="monthlyRentalIncome"/);
  assert.match(html, /name="unitCount"/);
  assert.ok(html.includes("not required for a loan review"));
  assert.doesNotMatch(html, /aria-checked="true"/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("route is noindex and DSCR CTA points to new form", () => {
  assert.equal(getSeoConfigForPath("/dscr-inquiry").config.robots, "noindex,follow");
  assert.equal(DSCR_CONTACT_HREF, "/dscr-inquiry");
});
