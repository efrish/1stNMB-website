import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  SITE_URL,
  canonicalUrlForPath,
  getSeoConfigForPath,
} from "../src/seo/routeMetadata";

const PRIVATE_PATHS = [
  "/long-term-application", "/short-term-application",
  "/hard-money-inquiry", "/admin",
];
const MISSING_PATHS = [
  "/__production-smoke-missing-page__", "/hard-money-loans/__production-smoke-missing-page__/",
];
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
export type Probe = {
  url: string;
  canonical: string;
  kind: "public" | "private" | "missing";
  apex: boolean;
  title: string;
};
type Hop = { url: string; status: number; location: string | null };
type Reply = { hops: Hop[]; url: string; status: number; html: string; headers: Headers };
type Bounds = { timeoutMs: number; maxBytes: number; maxRedirects: number };
const DEFAULT_BOUNDS: Bounds = { timeoutMs: 10_000, maxBytes: 1_048_576, maxRedirects: 4 };

export function validateOrigins(canonical: string, apex: string) {
  for (const value of [canonical, apex]) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== value || url.username || url.password)
      throw new Error("Supply HTTPS origins only, without paths or trailing slashes.");
  }
  if (canonical !== SITE_URL || new URL(canonical).hostname !== `www.${new URL(apex).hostname}`)
    throw new Error("Origins must match the SEO canonical www host and its apex.");
}

export function buildProbes(sitemap: string, canonical: string, apex: string): Probe[] {
  validateOrigins(canonical, apex);
  const urls = [...sitemap.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((m) => m[1].trim());
  if (!urls.length || new Set(urls).size !== urls.length) throw new Error("Empty or duplicate sitemap URLs.");
  const probes: Probe[] = [];
  function add(path: string, kind: Probe["kind"]) {
    const { config, found } = getSeoConfigForPath(path);
    if ((kind !== "missing") !== found) throw new Error(`Unexpected metadata for ${path}`);
    const expected = canonicalUrlForPath(config.canonicalPath ?? path);
    for (const origin of [canonical, apex]) {
      probes.push({ url: `${origin}${path}`, canonical: expected, kind, apex: origin === apex, title: config.title });
    }
  }
  for (const value of urls) {
    const url = new URL(value);
    if (url.origin !== canonical || url.search || url.hash || canonicalUrlForPath(url.pathname) !== value)
      throw new Error(`Sitemap URL is not canonical: ${value}`);
    add(url.pathname, "public");
    if (url.pathname !== "/") add(url.pathname.replace(/\/$/, ""), "public");
  }
  for (const path of PRIVATE_PATHS) add(path, "private");
  for (const path of MISSING_PATHS) add(path, "missing");
  // Exercise query preservation without sending borrower data.
  add("/about/?smoke_probe=routing&source=read-only", "public");
  return probes;
}

/** Manual redirects keep every network request bounded and on the two approved origins. */
export async function boundedGet(
  url: string, allowedOrigins: Set<string>, fetcher: typeof fetch = fetch,
  bounds: Bounds = DEFAULT_BOUNDS,
): Promise<Reply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), bounds.timeoutMs);
  const hops: Hop[] = [];
  try {
    for (let index = 0; index <= bounds.maxRedirects; index++) {
      const target = new URL(url);
      if (!allowedOrigins.has(target.origin) || target.username || target.password)
        throw new Error(`Redirect outside approved origins: ${url}`);
      const response = await fetcher(url, {
        method: "GET", redirect: "manual", signal: controller.signal,
        headers: { Accept: "text/html", "User-Agent": "1stNMB-ReadOnly-Production-Smoke/1.0" },
      });
      const location = response.headers.get("location");
      hops.push({ url, status: response.status, location });
      if (REDIRECTS.has(response.status)) {
        await response.body?.cancel();
        if (!location) throw new Error(`Redirect missing Location at ${url}`);
        if (index === bounds.maxRedirects) throw new Error("Redirect limit exceeded");
        url = new URL(location, url).href;
        continue;
      }
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (reader) {
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > bounds.maxBytes) {
              await reader.cancel();
              throw new Error(`Response exceeds ${bounds.maxBytes} bytes`);
            }
            chunks.push(chunk.value);
          }
        } finally {
          reader.releaseLock();
        }
      }
      return { hops, url, status: response.status, headers: response.headers, html: Buffer.concat(chunks).toString("utf8") };
    }
    throw new Error("Redirect limit exceeded");
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}; chain=${JSON.stringify(hops)}`);
  } finally {
    clearTimeout(timer);
  }
}

function decode(value: string) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x27);/gi, (entity) =>
    ({ "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&#x27;": "'" })[entity.toLowerCase()]!);
}

function attrs(tag: string): Record<string, string> {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map((m) => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
}

export function inspect(probe: Probe, reply: Reply, canonicalOrigin: string): string[] {
  const failures: string[] = [];
  const expectedStatus = probe.kind === "missing" ? 404 : 200;
  if (reply.status !== expectedStatus) failures.push(`Expected HTTP ${expectedStatus}, got ${reply.status}`);
  const start = new URL(probe.url);
  const end = new URL(reply.url);
  if (end.origin !== canonicalOrigin) failures.push(`Final host is not canonical: ${end.origin}`);
  if (end.pathname.replace(/\/$/, "") !== start.pathname.replace(/\/$/, "") || end.search !== start.search)
    failures.push(`Path/query changed: ${reply.url}`);
  if (probe.apex) {
    const first = reply.hops[0];
    const destination = first?.location ? new URL(first.location, first.url) : null;
    if (!first || ![301, 308].includes(first.status) || destination?.origin !== canonicalOrigin ||
      destination.pathname !== start.pathname || destination.search !== start.search)
      failures.push("Apex must issue a permanent, path/query-preserving redirect to www");
  }
  if (!reply.headers.get("content-type")?.toLowerCase().includes("text/html"))
    failures.push("Response is not HTML");
  // Only initial-document head metadata counts; never execute JavaScript.
  const clean = reply.html.replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const head = clean.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
  const links = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const canonicals = links.filter((a) => a.rel?.toLowerCase().split(/\s+/).includes("canonical")).map((a) => a.href);
  const meta = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const robots = meta.filter((a) => ["robots", "googlebot"].includes(a.name?.toLowerCase()))
    .map((a) => a.content ?? "").join(",");
  const rawNoindex = /\b(noindex|none)\b/i.test(robots);
  const headerNoindex = /\b(noindex|none)\b/i.test(reply.headers.get("x-robots-tag") ?? "");
  const title = decode(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  if (title !== probe.title) failures.push(`Wrong raw title: ${JSON.stringify(title)}; expected ${JSON.stringify(probe.title)}`);
  if (probe.kind === "missing") {
    if (canonicals.length) failures.push("Missing page must not advertise a canonical URL");
    if (!rawNoindex && !headerNoindex) failures.push("Missing page lacks noindex");
  } else {
    if (canonicals.length !== 1 || canonicals[0] !== probe.canonical)
      failures.push(`Canonical mismatch: ${JSON.stringify(canonicals)}; expected ${probe.canonical}`);
    if (probe.kind === "private" && !rawNoindex) failures.push("Private route lacks raw HTML noindex");
    if (probe.kind === "public" && (rawNoindex || headerNoindex)) failures.push("Public page is noindex");
  }
  return failures;
}

async function main() {
  const args = process.argv.slice(2);
  const canonical = args[args.indexOf("--canonical-origin") + 1];
  const apex = args[args.indexOf("--apex-origin") + 1];
  if (!args.includes("--canonical-origin") || !args.includes("--apex-origin") ||
      args.length !== 4 || new Set(args.filter((arg) => arg.startsWith("--"))).size !== 2)
    throw new Error("Usage: smoke:production --canonical-origin <verified www origin> --apex-origin <verified apex origin>");
  const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  const probes = buildProbes(sitemap, canonical, apex);
  const results = [];
  const startedAt = new Date().toISOString();
  // Sequential by design: one active GET, no retries, max five GETs per probe.
  for (const probe of probes) {
    try {
      const reply = await boundedGet(probe.url, new Set([canonical, apex]));
      results.push({ ...probe, status: reply.status, finalUrl: reply.url, hops: reply.hops, failures: inspect(probe, reply, canonical) });
    } catch (error) {
      results.push({ ...probe, failures: [error instanceof Error ? error.message : String(error)] });
    }
  }
  const failed = results.filter((r) => r.failures.length);
  console.log(JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), bounds: DEFAULT_BOUNDS,
    total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 2; });
}
