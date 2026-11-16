import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { boundedGet, buildProbes, inspect, type Probe } from "../scripts/production-smoke";

const canonical = "https://www.1stnmb.com";
const apex = "https://1stnmb.com";
const allowed = new Set([canonical, apex]);
const probe: Probe = { url: `${canonical}/about/`, canonical: `${canonical}/about/`, kind: "public", apex: false, title: "About & Info" };
function reply(html = `<title>About &amp; Info</title><link href="${probe.canonical}" rel="canonical"><meta content="index,follow" name="robots">`) {
  return { url: probe.url, status: 200, hops: [{ url: probe.url, status: 200, location: null }],
    html: `<html><head>${html}</head><body></body></html>`, headers: new Headers({ "content-type": "text/html" }) };
}

test("expectations follow every sitemap entry with both hosts and slash variants", () => {
  const xml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  const probes = buildProbes(xml, canonical, apex);
  for (const [, url] of xml.matchAll(/<loc>(.*?)<\/loc>/g)) {
    assert.ok(probes.some((p) => p.url === url));
    assert.ok(probes.some((p) => p.url === url.replace(canonical, apex)));
  }
  assert.equal(probes.filter((p) => p.kind === "private").length, 8);
  assert.equal(probes.filter((p) => p.kind === "missing").length, 4);
  assert.throws(() => buildProbes("<loc>https://example.com/</loc>", canonical, apex));
  assert.throws(() => buildProbes("", canonical, apex));
});

test("raw metadata detects homepage fallbacks, wrong canonicals, and public noindex", () => {
  assert.deepEqual(inspect(probe, reply(), canonical), []);
  assert.ok(inspect(probe, reply("<title>Home</title>"), canonical).length >= 2);
  const blocked = reply();
  blocked.headers.set("x-robots-tag", "noindex");
  assert.ok(inspect(probe, blocked, canonical).some((f) => f.includes("noindex")));
});

test("private noindex must be in raw head, not scripts, comments, body or headers alone", () => {
  const privateProbe = { ...probe, kind: "private" as const };
  const response = reply();
  response.headers.set("x-robots-tag", "noindex");
  response.html = response.html.replace("</head>", `<!-- <meta name="robots" content="noindex"> --><script>'<meta name="robots" content="noindex">'</script></head>`)
    .replace("</body>", '<meta name="robots" content="noindex"></body>');
  assert.ok(inspect(privateProbe, response, canonical).some((f) => f.includes("raw HTML noindex")));
  assert.deepEqual(inspect(privateProbe, reply(`<title>About &amp; Info</title><link rel="canonical" href="${probe.canonical}"><meta name='robots' content='noindex,follow'>`), canonical), []);
});

test("missing pages require a real 404, noindex, and no canonical", () => {
  const missing = { ...probe, kind: "missing" as const };
  const response = reply("<title>About &amp; Info</title><meta name=robots content=noindex>");
  assert.ok(inspect(missing, response, canonical).some((f) => f.includes("404")));
  response.status = 404;
  assert.deepEqual(inspect(missing, response, canonical), []);
});

test("apex must permanently redirect to www and preserve exact path and query", () => {
  const apexProbe = { ...probe, apex: true, url: `${apex}/about/?a=b` };
  const response = reply();
  response.url += "?a=b";
  response.hops = [{ url: apexProbe.url, status: 301, location: response.url as string | null }];
  assert.deepEqual(inspect(apexProbe, response, canonical), []);
  response.hops[0].location = `${canonical}/`;
  assert.ok(inspect(apexProbe, response, canonical).some((f) => f.includes("Apex")));
  response.hops[0].location = response.url;
  response.hops[0].status = 302;
  assert.ok(inspect(apexProbe, response, canonical).length);
});

test("GET only, manual redirects; off-host redirects and loops are bounded", async () => {
  let calls = 0;
  const fetcher = (async (_url, init) => {
    calls++;
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "manual");
    return new Response(null, { status: 301, headers: { location: "https://example.com/" } });
  }) as typeof fetch;
  await assert.rejects(boundedGet(probe.url, allowed, fetcher), /outside approved/);
  assert.equal(calls, 1);
  calls = 0;
  const loop = (async () => { calls++; return new Response(null, { status: 301, headers: { location: probe.url } }); }) as typeof fetch;
  await assert.rejects(boundedGet(probe.url, allowed, loop), /Redirect limit/);
  assert.equal(calls, 5);
});

test("response byte and time budgets fail explicitly", async () => {
  const bounds = { timeoutMs: 20, maxBytes: 10, maxRedirects: 1 };
  await assert.rejects(boundedGet(probe.url, allowed, (async () => new Response("01234567890")) as typeof fetch, bounds), /exceeds/);
  const stalled = ((_url, init) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  })) as typeof fetch;
  await assert.rejects(boundedGet(probe.url, allowed, stalled, bounds), /aborted/);
});
