import assert from "node:assert/strict";
import { test } from "vitest";
import {
  API_NO_ROBOTS_HEADER,
  noIndexApiResponses,
} from "./noIndex";

test("API noindex middleware sets X-Robots-Tag before continuing", () => {
  const headers = new Map<string, string>();
  let nextCalls = 0;

  noIndexApiResponses(
    { url: "/api/applications?query=ignored" } as never,
    {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    } as never,
    () => {
      nextCalls += 1;
      assert.equal(headers.get("X-Robots-Tag"), API_NO_ROBOTS_HEADER);
    },
  );

  assert.equal(nextCalls, 1);
  assert.equal(headers.get("X-Robots-Tag"), "noindex, nofollow");
});

test("API noindex middleware applies to arbitrary API paths, including errors and 404s", () => {
  const headers = new Map<string, string>();
  let nextCalls = 0;

  noIndexApiResponses(
    { url: "/api/not-a-route/%E0%A4%A?private=true" } as never,
    {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    } as never,
    () => {
      nextCalls += 1;
    },
  );

  assert.equal(nextCalls, 1);
  assert.equal(headers.get("X-Robots-Tag"), API_NO_ROBOTS_HEADER);
});