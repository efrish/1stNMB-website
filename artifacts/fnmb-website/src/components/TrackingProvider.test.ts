import { parseAttribution, updateAttribution } from "./TrackingProvider";
import assert from "node:assert/strict";

// Fail the command, rather than merely logging, when an assertion fails.
console.assert = (value: unknown, message?: string) => assert.ok(value, message);

// Test parsing
const invalidJson = "{ malformed";
console.assert(parseAttribution(invalidJson) === null, "Malformed JSON should return null");

const validJson = JSON.stringify({ landingPath: "/test", other: 123 });
const parsed = parseAttribution(validJson);
console.assert(parsed?.landingPath === "/test", "Should parse valid string fields");
console.assert((parsed as any).other === undefined, "Should drop unknown fields");

// Test update logic - new landing
const fresh = updateAttribution(null, "http://test.com/path?utm_source=fb", "http://referrer.com/ref?query=1");
console.assert(fresh.landingPath === "/path", "Landing path captured");
console.assert(fresh.referrer === "http://referrer.com/ref", "Referrer captured and query stripped");
console.assert(fresh.utm_source === "fb", "UTM captured");

// Test update logic - enrich
const existingNoUtm = { landingPath: "/old" };
const enriched = updateAttribution(existingNoUtm, "http://test.com/?utm_campaign=summer", "");
console.assert(enriched.landingPath === "/old", "Landing path preserved");
console.assert(enriched.utm_campaign === "summer", "UTM enriched");

// Test update logic - ignore subsequent campaign if exists
const existingWithUtm = { landingPath: "/old", utm_campaign: "winter" };
const ignored = updateAttribution(existingWithUtm, "http://test.com/?utm_campaign=summer", "");
console.assert(ignored.utm_campaign === "winter", "Existing UTM preserved");

console.log("Tracking tests passed");
