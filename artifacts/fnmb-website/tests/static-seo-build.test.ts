import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  renderStaticNotFoundHtml,
  renderStaticSeoHtml,
  sitemapRoutes,
} from "../scripts/generate-static-seo";
import {
  canonicalUrlForPath,
  getSeoConfigForPath,
} from "../src/seo/routeMetadata";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath: string) =>
  readFileSync(resolve(root, relativePath), "utf8");
const template = read("index.html");
const sitemap = read("public/sitemap.xml");
const artifactConfig = read(".replit-artifact/artifact.toml");
const noindexRoutes = [
  "/long-term-application",
  "/short-term-application",
  "/hard-money-inquiry",
  "/admin",
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

test("every sitemap URL builds distinct raw metadata, canonical, and H1", () => {
  const routes = sitemapRoutes(sitemap);
  assert.equal(routes.length, 19);

  const titles = new Set<string>();
  const canonicals = new Set<string>();

  for (const route of routes) {
    const { config, found, normalizedPath } = getSeoConfigForPath(route);
    assert.equal(found, true, route);
    const rendered = renderStaticSeoHtml(template, route);
    const canonical = canonicalUrlForPath(normalizedPath);

    assert.match(
      rendered,
      new RegExp(
        `<title>${escapeHtml(config.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</title>`,
      ),
    );
    assert.ok(
      rendered.includes(
        `<meta name="description" content="${escapeHtml(config.description)}" />`,
      ),
      route,
    );
    assert.ok(
      rendered.includes(`<link rel="canonical" href="${canonical}" />`),
      route,
    );
    assert.ok(
      rendered.includes(`<meta property="og:url" content="${canonical}" />`),
      route,
    );
    assert.ok(
      rendered.includes(`<h1>${escapeHtml(config.heading)}</h1>`),
      route,
    );
    assert.equal((rendered.match(/<h1\b/g) ?? []).length, 1, route);
    assert.ok(rendered.includes('content="index,follow"'), route);

    titles.add(config.title);
    canonicals.add(canonical);
  }

  assert.equal(titles.size, routes.length);
  assert.equal(canonicals.size, routes.length);
});

test("sensitive application and administration routes build with raw noindex", () => {
  for (const route of noindexRoutes) {
    const rendered = renderStaticSeoHtml(template, route);
    const { config } = getSeoConfigForPath(route);
    assert.ok(
      rendered.includes(`<meta name="robots" content="${config.robots}" />`),
      route,
    );
    assert.ok(
      rendered.includes(`<h1>${escapeHtml(config.heading)}</h1>`),
      route,
    );
  }
});

test("custom 404 HTML is crawl-safe and has no canonical URL", () => {
  const rendered = renderStaticNotFoundHtml(template);
  assert.ok(rendered.includes("<title>Page Not Found | 1stNMB</title>"));
  assert.ok(
    rendered.includes('<meta name="robots" content="noindex,nofollow" />'),
  );
  assert.ok(rendered.includes("<h1>404 Page Not Found</h1>"));
  assert.ok(!rendered.includes('rel="canonical"'));
  assert.ok(!rendered.includes('property="og:url"'));
});

test("production routing sends each generated route to its route-specific HTML", () => {
  for (const route of [...sitemapRoutes(sitemap), ...noindexRoutes]) {
    if (route === "/") continue;
    // DSCR uses a generated directory index without changing hosting rules.
    if (route === "/dscr-loans") {
      const built = read("dist/public/dscr-loans/index.html");
      assert.ok(built.includes("<title>DSCR Rental Property Purchase &amp; Refinance Loans | 1stNMB</title>"));
      assert.ok(built.includes(`href="${canonicalUrlForPath(route)}"`));
      assert.match(built, /src="\/assets\/[^"]+\.js"/);
      continue;
    }
    assert.ok(artifactConfig.includes(`from = "${route}"`), route);
    assert.ok(artifactConfig.includes(`to = "${route}/index.html"`), route);
  }
  assert.ok(!artifactConfig.includes('from = "/*"'));
  assert.ok(
    artifactConfig.includes(
      'from = "/privacy"\nto = "/privacy-policy/index.html"',
    ),
  );
  assert.ok(
    artifactConfig.includes('from = "/terms"\nto = "/terms-of-use/index.html"'),
  );
});
