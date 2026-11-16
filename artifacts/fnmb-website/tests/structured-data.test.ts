import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalUrlForPath,
  getJsonLdDocument,
  isJsonLdIndexablePath,
  ORGANIZATION_ID,
  normalizeJsonLdPath,
} from "../src/components/jsonld";
import {
  JSON_LD_DATA_ATTRIBUTE,
  JSON_LD_SCRIPT_ID,
  resolveCanonicalAssetUrl,
  serializeJsonLd,
  syncJsonLdScript,
} from "../src/components/JsonLdScript";
import {
  HARD_MONEY_GUIDE_PATHS,
  HARD_MONEY_GUIDES,
} from "../src/content/hardMoneyGuides";

const TEST_LOGO_URL = "https://www.1stnmb.com/assets/test-logo.png";

type TestScript = {
  id: string;
  type: string;
  textContent: string | null;
  attributes: Record<string, string>;
  remove: () => void;
  setAttribute: (name: string, value: string) => void;
};

function createTestDocument() {
  const children: TestScript[] = [];
  const head = {
    querySelectorAll: (selector: string) => {
      if (
        !selector.includes(`#${JSON_LD_SCRIPT_ID}`) &&
        !selector.includes(`[${JSON_LD_DATA_ATTRIBUTE}]`)
      ) {
        return [];
      }
      return children.filter(
        (script) =>
          script.id === JSON_LD_SCRIPT_ID ||
          script.attributes[JSON_LD_DATA_ATTRIBUTE] !== undefined,
      );
    },
    appendChild: (script: TestScript) => {
      children.push(script);
    },
  };

  return {
    head,
    createElement: () => {
      const script = {
        id: "",
        type: "",
        textContent: null,
        attributes: {} as Record<string, string>,
        remove: () => {
          const index = children.indexOf(script);
          if (index >= 0) children.splice(index, 1);
        },
        setAttribute: (name: string, value: string) => {
          script.attributes[name] = value;
        },
      };
      return script;
    },
    managedScripts: () => children,
  } as unknown as Document & { managedScripts: () => TestScript[] };
}

function graphFor(path: string) {
  const document = getJsonLdDocument(path, { logoUrl: TEST_LOGO_URL });
  assert.ok(document, `Expected JSON-LD for ${path}`);
  return document["@graph"];
}

test("serializes valid JSON and escapes script-breaking text", () => {
  const json = serializeJsonLd({
    text: "</script><script>alert('xss')</script>",
    line: "\u2028",
  });

  assert.doesNotMatch(json, /<\/script>/i);
  assert.deepEqual(JSON.parse(json), {
    text: "</script><script>alert('xss')</script>",
    line: "\u2028",
  });
  assert.doesNotThrow(() =>
    JSON.parse(
      serializeJsonLd(getJsonLdDocument("/", { logoUrl: TEST_LOGO_URL })),
    ),
  );
});

test("uses the verified canonical origin and normalizes route URLs", () => {
  assert.equal(normalizeJsonLdPath("/services/"), "/services");
  assert.equal(normalizeJsonLdPath("/services?ref=mail"), "/services");
  assert.equal(canonicalUrlForPath("/"), "https://www.1stnmb.com/");
  assert.equal(
    canonicalUrlForPath("/blog/navigating-interest-rates-2025/"),
    "https://www.1stnmb.com/blog/navigating-interest-rates-2025/",
  );
  assert.equal(
    resolveCanonicalAssetUrl("/assets/fnmb-icon-built.png"),
    "https://www.1stnmb.com/assets/fnmb-icon-built.png",
  );

  for (const path of [
    "/",
    "/about",
    "/services",
    "/blog",
    "/blog/navigating-interest-rates-2025",
    "/contact",
    "/hard-money-loans",
    ...HARD_MONEY_GUIDE_PATHS,
  ]) {
    assert.equal(isJsonLdIndexablePath(path), true, path);
    for (const node of graphFor(path)) {
      if (typeof node.url === "string")
        assert.match(node.url, /^https:\/\/www\.1stnmb\.com\//);
    }
  }
});

test("homepage identifies the company as FinancialService with separate company identifiers", () => {
  const organization = graphFor("/").find(
    (node) => node["@id"] === ORGANIZATION_ID,
  );
  assert.ok(organization);
  assert.equal(organization["@type"], "FinancialService");
  assert.notEqual(organization["@type"], "MortgageBroker");
  assert.equal(organization.name, "1stNMB");
  assert.equal(
    organization.legalName,
    "Pacific Inter Capital Investment Solutions, Inc.",
  );
  assert.equal(organization.alternateName, "First Nationwide Mortgage Bankers");
  assert.equal(organization.telephone, "+1-818-371-1665");
  assert.equal(organization.email, "info@1stnmb.com");
  assert.deepEqual(organization.areaServed, {
    "@type": "AdministrativeArea",
    name: "California",
  });

  const address = organization.address as Record<string, unknown>;
  assert.equal(address.streetAddress, "21900 Burbank Blvd., #205");
  assert.equal(address.addressLocality, "Woodland Hills");
  assert.equal(address.addressRegion, "CA");
  assert.equal(address.postalCode, "91367");

  const identifiers = organization.identifier as Array<Record<string, unknown>>;
  assert.deepEqual(
    identifiers.map((identifier) => identifier.value),
    ["01875449", "327221"],
  );
  assert.ok(
    identifiers.every(
      (identifier) =>
        identifier["@type"] === "PropertyValue" &&
        typeof identifier["@id"] === "string",
    ),
  );
  assert.ok(
    identifiers.every((identifier) =>
      String(identifier["@id"]).startsWith("https://www.1stnmb.com/#"),
    ),
  );
});

test("Edward's visible licenses are attributed to a separate Person node", () => {
  const graph = graphFor("/about");
  const organization = graph.find((node) => node["@id"] === ORGANIZATION_ID);
  assert.equal(organization, undefined);
  const person = graph.find((node) => node["@type"] === "Person");
  assert.ok(person);
  assert.equal(person.name, "Edward Frish");
  const identifiers = person.identifier as Array<Record<string, unknown>>;
  assert.deepEqual(
    identifiers.map((identifier) => identifier.value),
    ["01252271", "1345213"],
  );
  assert.ok(
    !identifiers.some(
      (identifier) =>
        identifier.value === "01875449" || identifier.value === "327221",
    ),
  );
});

test("breadcrumbs use readable labels, canonical URLs, and one-based positions", () => {
  const postGraph = graphFor("/blog/navigating-interest-rates-2025");
  const breadcrumb = postGraph.find(
    (node) => node["@type"] === "BreadcrumbList",
  );
  assert.ok(breadcrumb);
  const items = breadcrumb.itemListElement as Array<Record<string, unknown>>;
  assert.deepEqual(
    items.map((item) => item.position),
    [1, 2, 3],
  );
  assert.deepEqual(
    items.map((item) => item.name),
    [
      "Home",
      "Mortgage Insights",
      "Navigating Interest Rates in 2025: What Buyers Need to Know",
    ],
  );
  assert.deepEqual(
    items.map((item) => item.item),
    [
      "https://www.1stnmb.com/",
      "https://www.1stnmb.com/blog/",
      "https://www.1stnmb.com/blog/navigating-interest-rates-2025/",
    ],
  );
});

test("service data stays limited to visible services and conditional language", () => {
  const serviceGraph = graphFor("/services").filter(
    (node) => node["@type"] === "Service",
  );
  assert.deepEqual(
    serviceGraph.map((service) => service.name),
    [
      "Long Term Mortgages",
      "Short Term / Bridge Loans",
      "Refinancing",
      "Investment Property Loans",
      "Hard Money Loans",
    ],
  );
  assert.ok(
    serviceGraph.every((service) => service.provider && service.areaServed),
  );

  const hardMoneyServices = graphFor("/hard-money-loans").filter(
    (node) => node["@type"] === "Service",
  );
  assert.equal(hardMoneyServices.length, 1);
  assert.match(String(hardMoneyServices[0].description), /business-purpose/i);
  assert.match(
    String(hardMoneyServices[0].description),
    /investment-property acquisitions, refinances, and renovations/i,
  );
  assert.doesNotMatch(
    JSON.stringify([...serviceGraph, ...hardMoneyServices]),
    /guaranteed approval|approval in 24 hours|90% LTC/i,
  );
});

test("FAQ structured data is omitted on existing routes and exact on every guide", () => {
  for (const path of [
    "/",
    "/about",
    "/services",
    "/blog",
    "/blog/navigating-interest-rates-2025",
    "/contact",
    "/hard-money-loans",
  ]) {
    assert.equal(
      graphFor(path).some((node) => node["@type"] === "FAQPage"),
      false,
      path,
    );
  }
  for (const guide of HARD_MONEY_GUIDES) {
    const faqPage = graphFor(`/hard-money-loans/${guide.slug}`).find(
      (node) => node["@type"] === "FAQPage",
    );
    assert.ok(faqPage);
    const questions = faqPage.mainEntity as Array<Record<string, unknown>>;
    assert.equal(questions.length, guide.faqs.length);
    assert.deepEqual(
      questions.map((question) => [
        question.name,
        (question.acceptedAnswer as Record<string, unknown>).text,
      ]),
      guide.faqs.map((faq) => [faq.question, faq.answer]),
    );
  }
});

test("navigation leaves one managed script and removes it on noindex routes", () => {
  const document = createTestDocument();
  const first = syncJsonLdScript(document, "/", { logoUrl: TEST_LOGO_URL });
  assert.ok(first);
  assert.equal(document.managedScripts().length, 1);
  assert.equal(document.managedScripts()[0].id, JSON_LD_SCRIPT_ID);

  const second = syncJsonLdScript(document, "/services", {
    logoUrl: TEST_LOGO_URL,
  });
  assert.ok(second);
  assert.equal(document.managedScripts().length, 1);
  assert.notEqual(first, second);
  assert.deepEqual(
    JSON.parse(document.managedScripts()[0].textContent ?? "{}")["@graph"].at(
      -1,
    )["@type"],
    "BreadcrumbList",
  );

  assert.equal(
    syncJsonLdScript(document, "/long-term-application", {
      logoUrl: TEST_LOGO_URL,
    }),
    null,
  );
  assert.equal(document.managedScripts().length, 0);
  assert.equal(
    syncJsonLdScript(document, "/short-term-application", {
      logoUrl: TEST_LOGO_URL,
    }),
    null,
  );
  assert.equal(
    syncJsonLdScript(document, "/hard-money-inquiry", {
      logoUrl: TEST_LOGO_URL,
    }),
    null,
  );
  assert.equal(
    syncJsonLdScript(document, "/admin", { logoUrl: TEST_LOGO_URL }),
    null,
  );
  assert.equal(
    syncJsonLdScript(document, "/missing-page", { logoUrl: TEST_LOGO_URL }),
    null,
  );
  assert.equal(
    syncJsonLdScript(document, "/blog/dscr-loans-explained", {
      logoUrl: TEST_LOGO_URL,
    }),
    null,
  );
  assert.equal(
    syncJsonLdScript(document, "/blog/first-time-buyer-guide", {
      logoUrl: TEST_LOGO_URL,
    }),
    null,
  );
  assert.equal(document.managedScripts().length, 0);
});
