import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { Route, Router } from "wouter";
import {
  HARD_MONEY_GUIDES,
  HARD_MONEY_GUIDE_PATHS,
} from "../src/content/hardMoneyGuides";
import HardMoneyGuide from "../src/pages/HardMoneyGuide";
import {
  getJsonLdDocument,
  isJsonLdIndexablePath,
} from "../src/components/jsonld";
import {
  getSeoConfigForPath,
  syncSeoMetadata,
} from "../src/components/SeoManager";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const expectedSlugs = [
  "california-bridge-loans",
  "fix-and-flip-financing",
  "second-position-subordinate-liens",
  "commercial-hard-money-loans",
  "construction-rehabilitation-draws",
  "purchase-loans",
  "refinance-loans",
  "hard-money-vs-dscr",
];

function renderGuide(path: string) {
  return renderToStaticMarkup(
    createElement(
      Router,
      { ssrPath: path },
      createElement(Route, {
        path: "/hard-money-loans/:slug",
        component: HardMoneyGuide,
      }),
    ),
  );
}

class FakeElement {
  readonly tagName: string;
  readonly attributes = new Map<string, string>();
  rel = "";
  href = "";
  remove = () => {};

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
}

class FakeDocument {
  title = "";
  readonly elements: FakeElement[] = [];
  readonly head = {
    querySelector: <T extends FakeElement>(selector: string) => {
      const element = this.elements.find((candidate) => {
        if (selector === 'link[rel="canonical"]') {
          return candidate.tagName === "link" && candidate.rel === "canonical";
        }
        const match = selector.match(/^(meta)\[(name|property)="([^"]+)"\]$/);
        return (
          match !== null &&
          candidate.tagName === match[1] &&
          candidate.getAttribute(match[2]) === match[3]
        );
      });
      return (element as T | undefined) ?? null;
    },
    appendChild: (element: FakeElement) => {
      this.elements.push(element);
      return element;
    },
  };

  createElement(tagName: string) {
    const element = new FakeElement(tagName);
    element.remove = () => {
      const index = this.elements.indexOf(element);
      if (index >= 0) this.elements.splice(index, 1);
    };
    return element;
  }
}

function metadataValue(
  document: FakeDocument,
  selector: string,
  attribute: string,
) {
  return document.head
    .querySelector<FakeElement>(selector)
    ?.getAttribute(attribute);
}

test("the hard-money hub contains the requested distinct guides", () => {
  assert.deepEqual(
    HARD_MONEY_GUIDES.map((guide) => guide.slug),
    expectedSlugs,
  );
  assert.equal(new Set(HARD_MONEY_GUIDES.map((guide) => guide.h1)).size, 8);
  assert.equal(
    new Set(HARD_MONEY_GUIDES.map((guide) => guide.description)).size,
    8,
  );

  for (const guide of HARD_MONEY_GUIDES) {
    assert.ok(guide.summary.length >= 2);
    for (const section of [
      guide.fit,
      guide.reviewed,
      guide.questions,
      guide.process,
      guide.tradeoffs,
      guide.alternatives,
    ]) {
      assert.ok(section.intro.length > 30, `${guide.slug}: ${section.heading}`);
      assert.ok(
        section.bullets.length >= 4,
        `${guide.slug}: ${section.heading}`,
      );
    }
    assert.ok(guide.faqs.length >= 3);
    assert.ok(guide.relatedSlugs.length >= 3);
    assert.ok(!guide.relatedSlugs.includes(guide.slug));
    assert.ok(guide.relatedSlugs.every((slug) => expectedSlugs.includes(slug)));
  }
});

test("all eight guide routes render one h1 and every FAQ question and answer", () => {
  for (const guide of HARD_MONEY_GUIDES) {
    const path = `/hard-money-loans/${guide.slug}`;
    const html = renderGuide(path);

    assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${path}: h1 count`);
    assert.match(html, /Questions about your scenario\?/);
    assert.match(html, /href="\/about"/);
    assert.match(html, /Meet Edward Frish, President \/ Broker \/ Owner/);
    assert.doesNotMatch(
      html,
      /\b(?:personally reviewed|personally authored|authored by)\b/i,
    );

    for (const faq of guide.faqs) {
      assert.ok(html.includes(faq.question), `${path}: missing FAQ question`);
      assert.ok(html.includes(faq.answer), `${path}: missing FAQ answer`);
    }
  }
});

test("each guide has matching indexable metadata and route schema", () => {
  for (const guide of HARD_MONEY_GUIDES) {
    const path = `/hard-money-loans/${guide.slug}`;
    const document = new FakeDocument();
    syncSeoMetadata(document as unknown as Document, path);
    const seo = getSeoConfigForPath(path);
    const canonical = `https://www.1stnmb.com${path}/`;

    assert.equal(document.title, seo.config.title);
    assert.equal(
      metadataValue(document, 'meta[name="robots"]', "content"),
      "index,follow",
    );
    assert.equal(
      metadataValue(document, 'meta[property="og:title"]', "content"),
      guide.seoTitle,
    );
    assert.equal(
      metadataValue(document, 'meta[property="og:url"]', "content"),
      canonical,
    );
    assert.equal(
      document.head.querySelector<FakeElement>('link[rel="canonical"]')?.href,
      canonical,
    );
    assert.ok(HARD_MONEY_GUIDE_PATHS.includes(path));
    assert.ok(isJsonLdIndexablePath(path));

    const graph = getJsonLdDocument(path, {
      logoUrl: "https://www.1stnmb.com/assets/test-logo.png",
    })?.["@graph"];
    assert.ok(graph);
    assert.ok(graph.some((node) => node["@type"] === "Service"));
    assert.ok(graph.some((node) => node["@type"] === "BreadcrumbList"));
    const faqNode = graph.find((node) => node["@type"] === "FAQPage");
    assert.deepEqual(
      (faqNode?.mainEntity as Array<{ name: string }>).map((item) => item.name),
      guide.faqs.map((faq) => faq.question),
    );
  }
});

test("metadata route transitions clean up stale values and cover excluded routes", () => {
  const document = new FakeDocument();
  const excludedRoutes = [
    ["/long-term-application", "noindex,follow"],
    ["/short-term-application", "noindex,follow"],
    ["/hard-money-inquiry", "noindex,follow"],
    ["/admin", "noindex,nofollow"],
    ["/missing", "noindex,nofollow"],
  ] as const;

  syncSeoMetadata(document as unknown as Document, HARD_MONEY_GUIDE_PATHS[0]);
  for (const [path, robots] of excludedRoutes) {
    syncSeoMetadata(document as unknown as Document, path);
    const seo = getSeoConfigForPath(path);
    assert.equal(document.title, seo.config.title);
    assert.equal(
      metadataValue(document, 'meta[name="robots"]', "content"),
      robots,
    );
    assert.equal(
      metadataValue(document, 'meta[property="og:title"]', "content"),
      seo.config.title,
    );
    assert.equal(
      metadataValue(document, 'meta[property="og:url"]', "content"),
      path === "/missing" ? undefined : `https://www.1stnmb.com${path}/`,
    );
    assert.equal(
      document.head.querySelector<FakeElement>('link[rel="canonical"]')?.href,
      path === "/missing" ? undefined : `https://www.1stnmb.com${path}/`,
    );
    assert.equal(isJsonLdIndexablePath(path), false);
  }
});

test("the guide sources avoid unsupported numeric, lien-metric, promise, and legal/tax advice claims", () => {
  const contentDirectory = resolve(root, "src/content/hardMoneyGuides");
  const content = readdirSync(contentDirectory)
    .filter((file) => file.endsWith(".ts"))
    .map((file) => read(`src/content/hardMoneyGuides/${file}`))
    .join("\n");
  const scannedSources = [
    read("src/pages/HardMoneyGuide.tsx"),
    read("src/pages/HardMoneyLoans.tsx"),
    content,
  ].join("\n");

  assert.doesNotMatch(scannedSources, /\$\s?\d/i);
  assert.doesNotMatch(scannedSources, /\b\d+(?:\.\d+)?%/i);
  assert.doesNotMatch(scannedSources, /\bAPR\b/i);
  assert.doesNotMatch(
    scannedSources,
    /\b(?:within|in|as little as)\s+\d+\s*(?:hours?|days?|weeks?)\b/i,
  );
  assert.doesNotMatch(
    scannedSources,
    /(?:\b\d+(?:\.\d+)?\s*points?\b|\bLTV\b|\bLTC\b|\bARV\b)/i,
  );
  assert.doesNotMatch(
    scannedSources,
    /\b(?:legal|tax)\s+(?:advice|guidance|recommendation)\b/i,
  );

  const unsupportedPromise =
    /\b(?:guaranteed?|guarantees?|promises?)\s+(?:approval|funding|timing|outcome|repayment|value|savings?)\b/gi;
  for (const match of scannedSources.matchAll(unsupportedPromise)) {
    const context = scannedSources.slice(
      Math.max(0, (match.index ?? 0) - 80),
      match.index,
    );
    assert.match(
      context,
      /\b(?:no|not|never|without|none|does not|is not|isn't|cannot|can't)\b/i,
      `unsupported positive promise near "${match[0]}"`,
    );
  }
});

test("guide implementation is split into focused topic modules with a stable index API", () => {
  const files = readdirSync(resolve(root, "src/content/hardMoneyGuides"));
  assert.ok(files.includes("index.ts"));
  assert.ok(files.includes("types.ts"));
  assert.equal(files.filter((file) => file.endsWith(".ts")).length, 10);
  assert.ok(!files.includes("hardMoneyGuides.ts"));
});
