import assert from "node:assert/strict";
import test from "node:test";
import { processInquirySubmission } from "../src/pages/HardMoneyInquiry.logic";
import { hardMoneyInquirySchema } from "../src/pages/HardMoneyInquiry.schema";
import { checkHoneypot, manageFocus } from "../src/pages/HardMoneyInquiry.dom-helpers";
import { renderToStaticMarkup } from "react-dom/server";
import { getSeoConfigForPath } from "../src/components/SeoManager";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import HardMoneyInquiryPage from "../src/pages/HardMoneyInquiry";

test("the real inquiry renders with form context, unique IDs, and labelled radio groups even without browser storage", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Router ssrPath="/hard-money-inquiry"><HardMoneyInquiryPage /></Router>
    </QueryClientProvider>
  );
  assert.match(html, /name="propertyAddress"/);
  assert.match(html, /name="website"/);
  assert.match(html, /aria-labelledby="hm-purpose-label"/);
  assert.match(html, /aria-labelledby="hm-collateral-label"/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("hard-money-inquiry validation schema rejects invalid fields", () => {
  const baseValidData = {
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "1234567890",
    propertyAddress: "123 Main St",
    propertyType: "Single Family",
    estimatedValue: "500000",
    amountRequested: "300000",
    existingMortgagesLiens: "0",
    purpose: "Purchase",
    businessUse: "Fix and Flip",
    closingTimeline: "30 days",
    occupancy: "non-owner-occupied",
    nonOwnerOccupiedConfirmation: true,
    contactConsent: true
  };

  // 1. Valid data passes
  const validResult = hardMoneyInquirySchema.safeParse(baseValidData);
  assert.equal(validResult.success, true);

  // 2. Negative existing mortgages fails
  const negativeMortgages = { ...baseValidData, existingMortgagesLiens: "-1000" };
  const negResult = hardMoneyInquirySchema.safeParse(negativeMortgages);
  assert.equal(negResult.success, false);
  if (!negResult.success) {
    assert.match(negResult.error.issues[0].message, /cannot be negative/i);
  }

  // 3. Collateral validation: if collateral is provided, occupancy must be provided
  const collateralMissingOccupancy = { ...baseValidData, additionalCollateral: "123 Second St" };
  const colResult1 = hardMoneyInquirySchema.safeParse(collateralMissingOccupancy);
  assert.equal(colResult1.success, false);
  if (!colResult1.success) {
    assert.equal(colResult1.error.issues[0].message, "Provide both the collateral details and its occupancy.");
  }

  const collateralWithOccupancy = { 
    ...baseValidData, 
    additionalCollateral: "123 Second St", 
    additionalCollateralOccupancy: "owner-occupied" 
  };
  const colResult2 = hardMoneyInquirySchema.safeParse(collateralWithOccupancy);
  assert.equal(colResult2.success, true);
});

test("hard-money-inquiry logic handles double submit correctly", async () => {
  let callCount = 0;
  const mutateAsync = async () => {
    callCount++;
    return { reference: "REF-123" };
  };

  // If isSubmitting is true, it should return null immediately and not call mutateAsync
  const result = await processInquirySubmission(
    {} as any, 
    true, // isSubmitting = true
    mutateAsync, 
    () => undefined
  );

  assert.equal(result, null);
  assert.equal(callCount, 0);
});

test("hard-money-inquiry logic handles honeypot rejection without hitting API", async () => {
  let callCount = 0;
  const mutateAsync = async () => {
    callCount++;
    return { reference: "REF-123" };
  };

  const honeypotData = { website: "http://bot.com" };

  const result = await processInquirySubmission(
    honeypotData as any, 
    false,
    mutateAsync, 
    () => undefined
  );

  assert.equal(result?.type, "honeypot");
  assert.equal(callCount, 0);
});

test("hard-money-inquiry logic processes successful submission", async () => {
  const mutateAsync = async () => ({ reference: "VALID-REF-999" });
  
  const result = await processInquirySubmission(
    {} as any, 
    false,
    mutateAsync, 
    () => undefined
  );

  assert.equal(result?.type, "success");
  if (result?.type === "success") {
    assert.equal(result.reference, "VALID-REF-999");
  }
});

test("hard-money-inquiry logic catches missing reference as error", async () => {
  const mutateAsync = async () => ({}); // No reference returned
  
  const result = await processInquirySubmission(
    {} as any, 
    false,
    mutateAsync, 
    () => undefined
  );

  assert.equal(result?.type, "error");
  if (result?.type === "error") {
    assert.match(result.message, /missing reference/i);
  }
});

test("hard-money-inquiry logic transforms 409 conflict appropriately", async () => {
  const mutateAsync = async () => {
    const error: any = new Error("Conflict");
    error.status = 409;
    throw error;
  };
  
  const result = await processInquirySubmission(
    {} as any, 
    false,
    mutateAsync, 
    () => undefined
  );

  assert.equal(result?.type, "conflict");
  if (result?.type === "conflict") {
    assert.match(result.message, /conflicts with a recently submitted inquiry/i);
  }
});

test("hard-money-inquiry page is configured with noindex", () => {
  const seo = getSeoConfigForPath("/hard-money-inquiry");
  assert.equal(seo.config.title, "Hard Money Inquiry | 1stNMB");
  assert.equal(seo.config.robots, "noindex,follow");
});

test("checkHoneypot correctly identifies populated website field in FormData", () => {
  // Mock HTMLFormElement and FormData
  class MockFormData {
    private data: Record<string, string>;
    constructor(form: any) {
      this.data = form.data;
    }
    get(key: string) {
      return this.data[key] || null;
    }
  }

  // Replace global FormData for the test
  const OriginalFormData = global.FormData;
  (global as any).FormData = MockFormData;

  try {
    const fakeFormFilled = { data: { website: "http://bot.com" } } as any;
    const fakeFormEmpty = { data: { website: "" } } as any;

    // React state caught it
    assert.equal(checkHoneypot(null, "http://bot.com"), true);
    
    // React state missed it, but DOM caught it
    assert.equal(checkHoneypot(fakeFormFilled, undefined), true);
    
    // Both missed it (legit user)
    assert.equal(checkHoneypot(fakeFormEmpty, undefined), false);
    
  } finally {
    global.FormData = OriginalFormData;
  }
});

test("manageFocus routes focus correctly to success or error refs", () => {
  let successFocused = false;
  let errorFocused = false;
  
  const successRef = { focus: () => { successFocused = true; } } as any;
  const errorRef = { focus: () => { errorFocused = true; } } as any;

  // Initial state, no focus
  assert.equal(manageFocus(false, null, successRef, errorRef), "no-focus");
  assert.equal(successFocused, false);
  assert.equal(errorFocused, false);

  // Success state, routes to success
  assert.equal(manageFocus(true, null, successRef, errorRef), "success-focus");
  assert.equal(successFocused, true);
  
  successFocused = false; // reset
  
  // Error state, routes to error
  assert.equal(manageFocus(false, { message: "Error" }, successRef, errorRef), "error-focus");
  assert.equal(errorFocused, true);
});
