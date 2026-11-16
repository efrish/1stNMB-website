import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { getJsonLdDocument } from "../src/components/jsonld";
import { HARD_MONEY_GUIDES } from "../src/content/hardMoneyGuides";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), "utf8");
const guideContentSource = readdirSync(resolve(root, "src/content/hardMoneyGuides"))
  .filter((file) => file.endsWith(".ts"))
  .map((file) => read(`src/content/hardMoneyGuides/${file}`))
  .join("\n");
const visibleSource = [
  read("src/pages/Home.tsx"),
  read("src/pages/About.tsx"),
  read("src/pages/Services.tsx"),
  read("src/pages/HardMoneyLoans.tsx"),
  read("src/pages/HardMoneyGuide.tsx"),
  guideContentSource,
  read("src/pages/Blog.tsx"),
  read("src/pages/BlogPost.tsx"),
  read("src/pages/Contact.tsx"),
  read("src/components/layout/Navbar.tsx"),
  read("src/components/layout/Footer.tsx"),
].join("\n");
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const fixtureOptions = { logoUrl: "https://www.1stnmb.com/assets/test-logo.png" };

test("organization identity, contact, address, and conditional description are grounded in visible copy", () => {
  const homepage = getJsonLdDocument("/", fixtureOptions);
  assert.ok(homepage);
  const organization = homepage["@graph"].find((node) => node["@type"] === "FinancialService");
  assert.ok(organization);

  for (const phrase of [
    "1stNMB is a mortgage and real-estate financing broker in California, offering financing guidance for homebuyers and real-estate investors.",
    "Investment property financing outside California is potentially available only through eligible lending partners and is subject to property, lender, state, licensing, and underwriting requirements.",
    "Pacific Inter Capital Investment Solutions, Inc.",
    "First Nationwide Mortgage Bankers",
    "01875449",
    "327221",
    "21900 Burbank Blvd., #205",
    "Woodland Hills, CA 91367",
    "(818) 371-1665",
    "info@1stnmb.com",
  ]) {
    assert.ok(
      normalize(visibleSource).includes(normalize(phrase)),
      `Visible source no longer contains: ${phrase}`,
    );
  }

  const description = String(organization.description);
  assert.ok(description.includes("mortgage and real-estate financing broker in California"));
  assert.ok(description.includes("eligible lending partners"));
  assert.equal(organization.legalName, "Pacific Inter Capital Investment Solutions, Inc.");
  assert.equal(organization.alternateName, "First Nationwide Mortgage Bankers");
});

test("the runtime schema manager imports the same actual logo asset as the visible layout", () => {
  const managerSource = read("src/components/JsonLdManager.tsx");
  assert.match(managerSource, /import logoAsset from ["']@assets\/fnmb-icon\.png["']/);
  assert.doesNotMatch(managerSource, /fnmb-icon-[A-Za-z0-9]+\.png/);
  assert.ok(existsSync(resolve(root, "../../attached_assets/fnmb-icon.png")));
});

test("service descriptions are exact visible copy, not unsupported service claims", () => {
  const servicesSource = read("src/pages/Services.tsx");
  const serviceNodes = getJsonLdDocument("/services", fixtureOptions)?.["@graph"]
    .filter((node) => node["@type"] === "Service") ?? [];
  assert.equal(serviceNodes.length, 5);

  for (const service of serviceNodes) {
    const description = normalize(String(service.description));
    assert.ok(normalize(servicesSource).includes(description), `Service not present in Services page: ${service.name}`);
    assert.doesNotMatch(description, /approval in 24 hours|90% LTC|close[sd]? on time/i);
  }

  const hardMoneyService = getJsonLdDocument("/hard-money-loans", fixtureOptions)?.["@graph"]
    .find((node) => node["@type"] === "Service");
  assert.ok(hardMoneyService);
  assert.ok(normalize(read("src/pages/HardMoneyLoans.tsx")).includes(normalize(String(hardMoneyService.description))));
  assert.match(read("src/pages/HardMoneyLoans.tsx"), /business-purpose hard-money and bridge financing/i);
  assert.match(read("src/pages/HardMoneyLoans.tsx"), /investment-property acquisitions, refinances, and renovations/i);
});

test("breadcrumb labels correspond to visible route headings/navigation", () => {
  const routeSources: Record<string, string> = {
    "/about": read("src/pages/About.tsx") + read("src/components/layout/Footer.tsx"),
    "/services": read("src/pages/Services.tsx"),
    "/blog": read("src/pages/Blog.tsx"),
    "/blog/navigating-interest-rates-2025": read("src/pages/BlogPost.tsx") + read("src/pages/Blog.tsx"),
    "/contact": read("src/pages/Contact.tsx"),
    "/hard-money-loans": read("src/pages/HardMoneyLoans.tsx") + read("src/components/layout/Footer.tsx"),
  };
  for (const guide of HARD_MONEY_GUIDES) {
    routeSources[`/hard-money-loans/${guide.slug}`] =
      read("src/pages/HardMoneyGuide.tsx") + guideContentSource;
  }
  for (const [path, source] of Object.entries(routeSources)) {
    const routeAndNavigationSource = source + read("src/components/layout/Navbar.tsx");
    const graph = getJsonLdDocument(path, fixtureOptions)?.["@graph"] ?? [];
    const breadcrumb = graph.find((node) => node["@type"] === "BreadcrumbList");
    assert.ok(breadcrumb, path);
    for (const item of breadcrumb.itemListElement as Array<Record<string, unknown>>) {
      assert.ok(normalize(routeAndNavigationSource).includes(normalize(String(item.name))), `${path} breadcrumb not visible: ${item.name}`);
    }
  }
});

test("FAQ data is omitted from existing pages and exact shared guide data powers FAQPage", () => {
  for (const path of ["/", "/about", "/services", "/blog", "/blog/navigating-interest-rates-2025", "/contact", "/hard-money-loans"]) {
    const graph = getJsonLdDocument(path, fixtureOptions)?.["@graph"] ?? [];
    assert.equal(graph.some((node) => node["@type"] === "FAQPage"), false);
  }

  for (const guide of HARD_MONEY_GUIDES) {
    const path = `/hard-money-loans/${guide.slug}`;
    const graph = getJsonLdDocument(path, fixtureOptions)?.["@graph"] ?? [];
    const faqPage = graph.find((node) => node["@type"] === "FAQPage");
    assert.ok(faqPage, `${path} should emit FAQPage`);
    const questions = faqPage.mainEntity as Array<Record<string, unknown>>;
    assert.deepEqual(
      questions.map((question) => ({
        question: question.name,
        answer: (question.acceptedAnswer as Record<string, unknown>).text,
      })),
      guide.faqs.map((faq) => ({ question: faq.question, answer: faq.answer })),
    );
    assert.match(visibleSource, /Common questions/);
  }
});
