import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { getLendingOffer, withOfferContext } from "../src/lib/lending-offers";
import { updateAttribution, parseAttribution } from "../src/components/TrackingProvider";
import { processContactSubmission } from "../src/pages/Contact.logic";
import { processInquirySubmission } from "../src/pages/HardMoneyInquiry.logic";
import { hardMoneyInquirySchema } from "../src/pages/HardMoneyInquiry.schema";
import { contactSchema } from "../src/pages/Contact.schema";

test("offer selection is allowlisted and survives query reload without storing personal data", () => {
  assert.equal(getLendingOffer("?offer=dscr&utm_source=chatgpt"), "dscr");
  assert.equal(getLendingOffer("?offer=construction"), "construction");
  assert.equal(getLendingOffer("?offer=fix-and-flip"), "fix-and-flip");
  assert.equal(getLendingOffer("?offer=constructor"), undefined);
  assert.equal(getLendingOffer("?offer=unknown"), undefined);
});

test("hard-money evidence rejection explains refresh/review and preserves form input", async () => {
  const values = { firstName: "Synthetic", marketingConsent: false } as any;
  const before = JSON.stringify(values);
  const result = await processInquirySubmission(values, false, async () => { throw { status: 428 }; }, () => undefined);
  assert.equal(result?.type, "error");
  assert.match(result?.type === "error" ? result.message : "", /refresh.*review/);
  assert.match(result?.type === "error" ? result.message : "", /Marketing is optional/);
  assert.equal(JSON.stringify(values), before);
});

const campaign = updateAttribution(
  updateAttribution(null, "https://www.1stnmb.com/", ""),
  "https://www.1stnmb.com/dscr-loans?utm_source=chatgpt&utm_medium=paid&utm_campaign=lending-test&utm_content=dscr",
  "",
);

test("campaign is acquired after an untagged visit and preserved through navigation/reload", () => {
  const reloaded = parseAttribution(JSON.stringify(campaign));
  const atForm = updateAttribution(reloaded, "https://www.1stnmb.com/contact?offer=dscr", "");
  assert.equal(atForm.utm_source, "chatgpt");
  assert.equal(atForm.utm_campaign, "lending-test");
  assert.equal(atForm.utm_content, "dscr");
});

test("DSCR context and campaign reach a completed contact inquiry, using only a mocked transport", async () => {
  const values = contactSchema.parse({
    name: "Safe Test", email: "safe@example.com", phone: "", preferredContactMethod: "email",
    topic: "financing", message: "Rental property purchase review", consent: true, website: "",
  });
  let sent: any;
  let state: any;
  const result = await processContactSubmission(
    { ...values, message: withOfferContext(values.message, "dscr") }, false,
    (async (_url: unknown, init: any) => {
      sent = JSON.parse(init.body);
      return { ok: true, json: async () => ({ reference: "MOCK-DSCR" }) };
    }) as any,
    () => campaign,
    { get: () => state, set: value => { state = value; }, clear: () => { state = null; } },
    webcrypto.subtle as any, () => "mock-dscr-key",
  );
  assert.equal(result?.type, "success");
  assert.match(sent.message, /DSCR rental-property purchase\/refinance/);
  assert.equal(sent.topic, "financing");
  assert.equal(sent.attribution.utm_source, "chatgpt");
  assert.equal(state, null);
  assert.equal(contactSchema.safeParse({ ...values, consent: false }).success, false);
});

for (const offer of ["construction", "fix-and-flip"] as const) {
  test(`${offer} context and campaign reach completed hard-money inquiry with acknowledgments preserved`, async () => {
    const values = hardMoneyInquirySchema.parse({
      firstName: "Safe", lastName: "Test", email: "safe@example.com", phone: "8185550100",
      propertyAddress: "Test property", propertyType: "Investment", estimatedValue: 500000,
      amountRequested: 200000, existingMortgagesLiens: 0, purpose: "Purchase",
      businessUse: "Investment project", closingTimeline: "Flexible",
      occupancy: "non-owner-occupied", nonOwnerOccupiedConfirmation: true,
      contactConsent: true, notes: "Project details",
    });
    let sent: any;
    const result = await processInquirySubmission(
      { ...values, notes: withOfferContext(values.notes!, offer) }, false,
      async ({ data }) => { sent = data; return { reference: "MOCK-HM" }; },
      () => ({ ...campaign, utm_content: offer }),
    );
    assert.equal(result?.type, "success");
    assert.match(sent.notes, offer === "construction" ? /construction/ : /Fix-and-flip/);
    assert.equal(sent.attribution.utm_content, offer);
    assert.equal(sent.contactConsent, true);
    assert.equal(sent.nonOwnerOccupiedConfirmation, true);
    assert.equal(hardMoneyInquirySchema.safeParse({ ...values, contactConsent: false }).success, false);
    assert.equal(hardMoneyInquirySchema.safeParse({ ...values, nonOwnerOccupiedConfirmation: false }).success, false);
  });
}
