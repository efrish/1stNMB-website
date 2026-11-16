import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  CANONICAL_ORIGIN,
  canonicalUrlForPath,
  getJsonLdDocument,
} from "../src/components/jsonld";
import {
  HARD_MONEY_GUIDES,
  HARD_MONEY_GUIDE_PATHS,
} from "../src/content/hardMoneyGuides";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath: string) =>
  readFileSync(resolve(root, relativePath), "utf8");
const seoSource = read("src/seo/routeMetadata.ts");
const guideContentSource = readdirSync(
  resolve(root, "src/content/hardMoneyGuides"),
)
  .filter((file) => file.endsWith(".ts"))
  .map((file) => read(`src/content/hardMoneyGuides/${file}`))
  .join("\n");
const htmlSource = read("index.html");
const sitemapSource = read("public/sitemap.xml");
const robotsSource = read("public/robots.txt");
const blogSource = read("src/pages/Blog.tsx");
const fixtureOptions = { logoUrl: `${CANONICAL_ORIGIN}/assets/test-logo.png` };
const allowedIndexablePaths = [
  "/",
  "/about",
  "/services",
  "/blog",
  "/blog/navigating-interest-rates-2025",
  "/contact",
  "/hard-money-loans",
  "/dscr-loans",
  ...HARD_MONEY_GUIDE_PATHS,
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertFirstPartyUrl(value: string, path: string): void {
  if (value === "https://schema.org") return;
  if (
    value.startsWith("https://www2.dre.ca.gov/") ||
    value.startsWith("https://www.nmlsconsumeraccess.org/")
  ) {
    return;
  }
  assert.ok(
    value.startsWith(CANONICAL_ORIGIN),
    `${path} points at a non-canonical first-party URL: ${value}`,
  );
}

function assertDocumentUrls(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertDocumentUrls(item, `${path}[${index}]`),
    );
    return;
  }
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && /^https?:\/\//.test(value)) {
      assertFirstPartyUrl(value, path);
    }
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "@context" || key === "@type") continue;
    assertDocumentUrls(child, `${path}.${key}`);
  }
}

test("JSON-LD canonical origin and route set match existing SeoManager, HTML, sitemap, and robots", () => {
  const seoOrigin = seoSource.match(/const SITE_URL = "([^"]+)"/)?.[1];
  const htmlOrigin = htmlSource
    .match(/<link rel="canonical" href="([^"]+)\/?"/)?.[1]
    ?.replace(/\/$/, "");
  const sitemapOrigins = [
    ...sitemapSource.matchAll(/<loc>(https:\/\/[^<]+)<\/loc>/g),
  ].map((match) => new URL(match[1]).origin);
  const robotsSitemap = robotsSource.match(
    /Sitemap:\s*(https:\/\/[^/]+\/sitemap\.xml)/,
  )?.[1];

  assert.equal(seoOrigin, CANONICAL_ORIGIN);
  assert.equal(htmlOrigin, CANONICAL_ORIGIN);
  assert.ok(sitemapOrigins.length > 0);
  assert.ok(sitemapOrigins.every((origin) => origin === CANONICAL_ORIGIN));
  assert.equal(robotsSitemap, `${CANONICAL_ORIGIN}/sitemap.xml`);

  for (const path of allowedIndexablePaths) {
    if (path.startsWith("/hard-money-loans/")) {
      const guide = HARD_MONEY_GUIDES.find(
        (item) => `/hard-money-loans/${item.slug}` === path,
      );
      assert.ok(guide, `Missing guide metadata for ${path}`);
      assert.match(seoSource, /HARD_MONEY_GUIDES/);
      assert.match(guideContentSource, new RegExp(escapeRegex(guide.seoTitle)));
      assert.match(
        guideContentSource,
        new RegExp(escapeRegex(guide.description)),
      );
    } else {
      assert.match(
        seoSource,
        new RegExp(`\\n\\s*"${escapeRegex(path)}":\\s*\\{`),
        `SeoManager route config missing ${path}`,
      );
    }
    assert.match(
      sitemapSource,
      new RegExp(`<loc>${escapeRegex(canonicalUrlForPath(path))}</loc>`),
      `sitemap missing ${path}`,
    );

    const document = getJsonLdDocument(path, fixtureOptions);
    assert.ok(document, `JSON-LD missing ${path}`);
    assertDocumentUrls(document, path);
    for (const node of document["@graph"]) {
      if (typeof node["@id"] === "string")
        assertFirstPartyUrl(node["@id"], `${path} @id`);
    }
  }
});

test("hard-money guide metadata has unique titles, descriptions, and canonical paths", () => {
  assert.equal(
    new Set(HARD_MONEY_GUIDES.map((guide) => guide.seoTitle)).size,
    HARD_MONEY_GUIDES.length,
  );
  assert.equal(
    new Set(HARD_MONEY_GUIDES.map((guide) => guide.description)).size,
    HARD_MONEY_GUIDES.length,
  );
  assert.equal(new Set(HARD_MONEY_GUIDE_PATHS).size, HARD_MONEY_GUIDES.length);
  for (const path of HARD_MONEY_GUIDE_PATHS) {
    assert.equal(canonicalUrlForPath(path), `https://www.1stnmb.com${path}/`);
  }
});

test("unpublished blog routes remain excluded from metadata and visible cards", () => {
  for (const missingSlug of [
    "dscr-loans-explained",
    "first-time-buyer-guide",
  ]) {
    assert.doesNotMatch(blogSource, new RegExp(escapeRegex(missingSlug)));
    assert.equal(
      getJsonLdDocument(`/blog/${missingSlug}`, fixtureOptions),
      null,
    );
    assert.doesNotMatch(
      seoSource,
      new RegExp(`\\n\\s*"\\/blog\\/${escapeRegex(missingSlug)}":\\s*\\{`),
    );
  }
});
