import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getJsonLdDocument } from "../src/components/jsonld";
import {
  JSON_LD_DATA_ATTRIBUTE,
  JSON_LD_SCRIPT_ID,
  serializeJsonLd,
} from "../src/components/JsonLdScript";
import {
  DEFAULT_IMAGE,
  canonicalUrlForPath,
  getSeoConfigForPath,
  normalizeSeoPath,
} from "../src/seo/routeMetadata";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = resolve(packageRoot, "dist/public");
const sitemapPath = resolve(packageRoot, "public/sitemap.xml");

const noindexStaticRoutes = [
  "/long-term-application",
  "/short-term-application",
  "/hard-money-inquiry",
  "/dscr-inquiry",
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

function replaceRequired(
  html: string,
  pattern: RegExp,
  replacement: string,
  label: string,
): string {
  if (!pattern.test(html)) {
    throw new Error(`Unable to find ${label} in the built HTML shell`);
  }
  return html.replace(pattern, replacement);
}

export function sitemapRoutes(xml: string): string[] {
  const routes = [
    ...xml.matchAll(/<loc>(https:\/\/www\.1stnmb\.com(?:\/[^<]*)?)<\/loc>/g),
  ].map((match) => normalizeSeoPath(new URL(match[1]).pathname));
  if (routes.length === 0) {
    throw new Error("No canonical routes were found in sitemap.xml");
  }
  return routes;
}

export function renderStaticSeoHtml(template: string, route: string): string {
  const { normalizedPath, config, found } = getSeoConfigForPath(route);
  if (!found) {
    throw new Error(`No SEO configuration exists for ${normalizedPath}`);
  }

  const canonicalUrl = canonicalUrlForPath(
    config.canonicalPath ?? normalizedPath,
  );
  const robots = config.robots ?? "index,follow";
  const type = config.type ?? "website";
  let html = template;

  html = replaceRequired(
    html,
    /<title>[^<]*<\/title>/,
    `<title>${escapeHtml(config.title)}</title>`,
    "title",
  );
  html = replaceRequired(
    html,
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${escapeHtml(config.description)}" />`,
    "description",
  );
  html = replaceRequired(
    html,
    /<meta name="robots" content="[^"]*" \/>/,
    `<meta name="robots" content="${robots}" />`,
    "robots directive",
  );
  html = replaceRequired(
    html,
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${canonicalUrl}" />`,
    "canonical link",
  );
  html = replaceRequired(
    html,
    /<meta property="og:title" content="[^"]*" \/>/,
    `<meta property="og:title" content="${escapeHtml(config.title)}" />`,
    "Open Graph title",
  );
  html = replaceRequired(
    html,
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${escapeHtml(config.description)}" />`,
    "Open Graph description",
  );
  html = replaceRequired(
    html,
    /<meta property="og:type" content="[^"]*" \/>/,
    `<meta property="og:type" content="${type}" />`,
    "Open Graph type",
  );
  html = replaceRequired(
    html,
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    "Open Graph URL",
  );
  html = replaceRequired(
    html,
    /<meta property="og:image" content="[^"]*" \/>/,
    `<meta property="og:image" content="${DEFAULT_IMAGE}" />`,
    "Open Graph image",
  );
  html = replaceRequired(
    html,
    /<meta name="twitter:title" content="[^"]*" \/>/,
    `<meta name="twitter:title" content="${escapeHtml(config.title)}" />`,
    "Twitter title",
  );
  html = replaceRequired(
    html,
    /<meta name="twitter:description" content="[^"]*" \/>/,
    `<meta name="twitter:description" content="${escapeHtml(config.description)}" />`,
    "Twitter description",
  );

  const jsonLd = getJsonLdDocument(normalizedPath);
  if (jsonLd) {
    const script = `    <script id="${JSON_LD_SCRIPT_ID}" ${JSON_LD_DATA_ATTRIBUTE}="true" type="application/ld+json">${serializeJsonLd(jsonLd)}</script>\n`;
    html = replaceRequired(
      html,
      /  <\/head>/,
      `${script}  </head>`,
      "closing head tag",
    );
  }

  const fallback = [
    '<div id="root">',
    '      <main data-static-seo-fallback="true" style="min-height:60vh;padding:4rem 1.5rem;background:#f8fafc;color:#17324d;font-family:Inter,Arial,sans-serif">',
    '        <div style="max-width:72rem;margin:0 auto">',
    `          <h1>${escapeHtml(config.heading)}</h1>`,
    `          <p>${escapeHtml(config.description)}</p>`,
    "        </div>",
    "      </main>",
    "    </div>",
  ].join("\n");
  html = replaceRequired(
    html,
    /<div id="root"><\/div>/,
    fallback,
    "application root",
  );

  return html;
}

export function renderStaticNotFoundHtml(template: string): string {
  const { config } = getSeoConfigForPath("/__not-found__");
  let html = template;

  html = replaceRequired(
    html,
    /<title>[^<]*<\/title>/,
    `<title>${escapeHtml(config.title)}</title>`,
    "title",
  );
  html = replaceRequired(
    html,
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${escapeHtml(config.description)}" />`,
    "description",
  );
  html = replaceRequired(
    html,
    /<meta name="robots" content="[^"]*" \/>/,
    '<meta name="robots" content="noindex,nofollow" />',
    "robots directive",
  );
  html = html.replace(/\s*<link rel="canonical" href="[^"]*" \/>/, "");
  html = html.replace(/\s*<meta property="og:url" content="[^"]*" \/>/, "");

  const fallback = [
    '<div id="root">',
    '      <main data-static-seo-fallback="true" style="min-height:60vh;padding:4rem 1.5rem;background:#f8fafc;color:#17324d;font-family:Inter,Arial,sans-serif">',
    '        <div style="max-width:48rem;margin:0 auto">',
    `          <h1>${escapeHtml(config.heading)}</h1>`,
    `          <p>${escapeHtml(config.description)}</p>`,
    '          <p><a href="/" style="color:#17324d;font-weight:700">Return to the 1stNMB home page</a></p>',
    "        </div>",
    "      </main>",
    "    </div>",
  ].join("\n");
  html = replaceRequired(
    html,
    /<div id="root"><\/div>/,
    fallback,
    "application root",
  );

  return html;
}

function outputPathForRoute(route: string): string {
  return route === "/"
    ? resolve(outputRoot, "index.html")
    : resolve(outputRoot, route.slice(1), "index.html");
}

export function generateStaticSeoPages(): string[] {
  const templatePath = resolve(outputRoot, "index.html");
  const template = readFileSync(templatePath, "utf8");
  const routes = [
    ...sitemapRoutes(readFileSync(sitemapPath, "utf8")),
    ...noindexStaticRoutes,
  ];

  for (const route of routes) {
    const outputPath = outputPathForRoute(route);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, renderStaticSeoHtml(template, route));
  }

  writeFileSync(
    resolve(outputRoot, "404.html"),
    renderStaticNotFoundHtml(template),
  );

  return routes;
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const routes = generateStaticSeoPages();
  console.log(`Generated route-specific HTML for ${routes.length} routes.`);
}
