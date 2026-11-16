import assert from "node:assert/strict";
import test from "node:test";
import {
  noIndexWebsiteMiddleware,
  noIndexWebsitePlugin,
  robotsHeaderForWebsiteUrl,
  WEBSITE_NO_ROBOTS_HEADER,
} from "../src/server/noIndex";

function runMiddleware(url: string) {
  const headers = new Map<string, string>();
  let nextCalls = 0;

  noIndexWebsiteMiddleware(
    { url },
    {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    },
    () => {
      nextCalls += 1;
    },
  );

  return { headers, nextCalls };
}

test("website middleware protects private route families", () => {
  for (const url of [
    "/long-term-application",
    "/short-term-application/",
    "/hard-money-inquiry?source=campaign",
    "/ADMIN/users",
    "/private/customer-data/",
    "/dashboard",
  ]) {
    const { headers, nextCalls } = runMiddleware(url);
    assert.equal(headers.get("X-Robots-Tag"), WEBSITE_NO_ROBOTS_HEADER, url);
    assert.equal(nextCalls, 1, url);
  }
});

test("website middleware handles case, encoded paths, and trailing slashes", () => {
  for (const url of [
    "/LoNg-TeRm-%61pplication/?utm_source=private",
    "/%61dmin%2Fstaff/?tab=applications",
    "/hard-money-inquiry/%63onfirmation/",
  ]) {
    assert.equal(
      robotsHeaderForWebsiteUrl(url),
      WEBSITE_NO_ROBOTS_HEADER,
      url,
    );
  }
});

test("website middleware protects inquiry and application confirmation paths", () => {
  for (const path of [
    "/inquiry-confirmation",
    "/applications/complete?reference=redacted",
    "/application/success/",
    "/confirmation/inquiry",
    "/hard-money-inquiry-confirmation",
    "/long-term-application/thank-you",
  ]) {
    assert.equal(
      robotsHeaderForWebsiteUrl(path),
      WEBSITE_NO_ROBOTS_HEADER,
      path,
    );
  }
});

test("public contact, legal, and content routes remain indexable", () => {
  for (const path of [
    "/",
    "/contact",
    "/contact?state=success",
    "/privacy",
    "/terms",
    "/accessibility",
    "/services",
    "/hard-money-loans",
    "/hard-money-loans/california-bridge-loans",
  ]) {
    const { headers, nextCalls } = runMiddleware(path);
    assert.equal(headers.has("X-Robots-Tag"), false, path);
    assert.equal(nextCalls, 1, path);
  }
});

test("API requests receive a route-level noindex header when proxied by Vite", () => {
  assert.equal(
    robotsHeaderForWebsiteUrl("/api/admin/applications?token=redacted"),
    WEBSITE_NO_ROBOTS_HEADER,
  );
});

test("plugin registers before Vite fallback on development and preview servers", () => {
  const plugin = noIndexWebsitePlugin();
  const developmentHandlers: unknown[] = [];
  const previewHandlers: unknown[] = [];

  plugin.configureServer?.({
    middlewares: {
      use(handler: unknown) {
        developmentHandlers.push(handler);
        return this;
      },
    },
  } as never);
  plugin.configurePreviewServer?.({
    middlewares: {
      use(handler: unknown) {
        previewHandlers.push(handler);
        return this;
      },
    },
  } as never);

  assert.equal(plugin.name, "fnmb-route-noindex-headers");
  assert.equal(developmentHandlers.length, 1);
  assert.equal(previewHandlers.length, 1);
  assert.equal(developmentHandlers[0], previewHandlers[0]);
  // No build hook is provided: static production hosting cannot accidentally
  // be represented as having path-aware headers that it does not support.
  assert.equal(plugin.generateBundle, undefined);
  assert.equal(plugin.transformIndexHtml, undefined);
});