import assert from "node:assert/strict";
import test from "node:test";
import {
  getCrmStatusLabel,
  getDeliveryStatusLabel,
  getResendFeedback,
  isCrmResendEligible,
} from "../src/pages/Admin";

test("manual CRM resend eligibility is limited to safe persisted statuses", () => {
  for (const status of ["pending", "failed", "permanent_failed", "skipped"]) {
    assert.equal(isCrmResendEligible(status), true, status);
  }

  for (const status of ["sent", "ambiguous", "sending", "unknown"]) {
    assert.equal(isCrmResendEligible(status), false, status);
  }
});

test("a failed resend preserves the previous row and describes safe refetch behavior", () => {
  const feedbackWithoutRefresh = getResendFeedback(false, false);
  assert.equal(feedbackWithoutRefresh.kind, "failure");
  assert.match(feedbackWithoutRefresh.message, /unchanged/i);
  assert.match(feedbackWithoutRefresh.message, /unknown/i);
  assert.match(feedbackWithoutRefresh.message, /reload/i);

  const feedbackAfterRefresh = getResendFeedback(false, true);
  assert.equal(feedbackAfterRefresh.kind, "failure");
  assert.match(feedbackAfterRefresh.message, /unknown/i);
  assert.match(feedbackAfterRefresh.message, /reloaded from the server/i);
});

test("CRM and channel status labels remain distinct and do not call unknown outcomes sent", () => {
  const crmLabels = [
    "pending",
    "sending",
    "sent",
    "failed",
    "permanent_failed",
    "ambiguous",
    "skipped",
  ].map(getCrmStatusLabel);
  assert.equal(new Set(crmLabels).size, crmLabels.length);
  assert.match(getCrmStatusLabel("ambiguous"), /unknown/i);
  assert.doesNotMatch(getCrmStatusLabel("ambiguous"), /sent/i);

  assert.equal(getDeliveryStatusLabel("ambiguous"), "Outcome unknown");
  assert.equal(getDeliveryStatusLabel("sent"), "Sent");
  assert.equal(getDeliveryStatusLabel("future_status"), "Status unknown");
});
