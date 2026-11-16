import assert from "node:assert/strict";
import test from "node:test";
import { getJsonLdDocument, type JsonLdDocument } from "../src/components/jsonld";
import { HARD_MONEY_GUIDE_PATHS } from "../src/content/hardMoneyGuides";

/**
 * This is the small, checked-in projection of the official Schema.org
 * vocabulary used by this artifact. It covers every type/property emitted by
 * jsonld.ts, including each property's domain and range. The source is the
 * official Schema.org JSON-LD vocabulary:
 * https://schema.org/version/latest/schemaorg-current-https.jsonld
 *
 * Keeping this projection local makes validation deterministic and offline;
 * it is deliberately not a hand-rolled "does it look like JSON?" check.
 */
type VocabularyType = {
  parents: string[];
};

type VocabularyProperty = {
  domains: string[];
  ranges: string[];
};

const types: Record<string, VocabularyType> = {
  Thing: { parents: [] },
  Intangible: { parents: ["Thing"] },
  StructuredValue: { parents: ["Intangible"] },
  ContactPoint: { parents: ["StructuredValue"] },
  PostalAddress: { parents: ["ContactPoint"] },
  PropertyValue: { parents: ["StructuredValue"] },
  Service: { parents: ["Intangible"] },
  Person: { parents: ["Thing"] },
  Organization: { parents: ["Thing"] },
  LocalBusiness: { parents: ["Organization"] },
  FinancialService: { parents: ["LocalBusiness"] },
  Place: { parents: ["Thing"] },
  AdministrativeArea: { parents: ["Place"] },
  CreativeWork: { parents: ["Thing"] },
  WebSite: { parents: ["CreativeWork"] },
  WebPage: { parents: ["CreativeWork"] },
  AboutPage: { parents: ["WebPage"] },
  CollectionPage: { parents: ["WebPage"] },
  ContactPage: { parents: ["WebPage"] },
  Article: { parents: ["CreativeWork"] },
  SocialMediaPosting: { parents: ["Article"] },
  BlogPosting: { parents: ["SocialMediaPosting"] },
  ItemList: { parents: ["Intangible"] },
  BreadcrumbList: { parents: ["ItemList"] },
  ListItem: { parents: ["Intangible"] },
  FAQPage: { parents: ["WebPage"] },
  Question: { parents: ["Thing"] },
  Answer: { parents: ["Thing"] },
  MediaObject: { parents: ["CreativeWork"] },
  ImageObject: { parents: ["MediaObject"] },
};

const properties: Record<string, VocabularyProperty> = {
  name: { domains: ["Thing"], ranges: ["Text"] },
  description: { domains: ["Thing"], ranges: ["Text", "TextObject"] },
  url: { domains: ["Thing"], ranges: ["URL"] },
  logo: { domains: ["Organization"], ranges: ["URL", "ImageObject"] },
  legalName: { domains: ["Organization"], ranges: ["Text"] },
  alternateName: { domains: ["Thing"], ranges: ["Text"] },
  telephone: { domains: ["Organization", "ContactPoint", "Person", "Place"], ranges: ["Text"] },
  email: { domains: ["Organization", "ContactPoint", "Person"], ranges: ["Text"] },
  address: { domains: ["Organization", "Person", "Place"], ranges: ["PostalAddress", "Text"] },
  areaServed: { domains: ["Organization", "Service", "ContactPoint"], ranges: ["AdministrativeArea", "GeoShape", "Place", "Text"] },
  identifier: { domains: ["Thing"], ranges: ["PropertyValue", "Text", "URL"] },
  contactPoint: { domains: ["Organization"], ranges: ["ContactPoint"] },
  contactType: { domains: ["ContactPoint"], ranges: ["Text"] },
  propertyID: { domains: ["PropertyValue"], ranges: ["Text", "URL"] },
  value: { domains: ["PropertyValue"], ranges: ["Boolean", "Number", "StructuredValue", "Text"] },
  jobTitle: { domains: ["Person"], ranges: ["DefinedTerm", "Text"] },
  worksFor: { domains: ["Person"], ranges: ["Organization"] },
  serviceType: { domains: ["Service"], ranges: ["GovernmentBenefitsType", "Text"] },
  provider: { domains: ["Service"], ranges: ["Organization", "Person"] },
  isPartOf: { domains: ["CreativeWork"], ranges: ["CreativeWork", "URL"] },
  publisher: { domains: ["CreativeWork"], ranges: ["Organization", "Person"] },
  inLanguage: { domains: ["CreativeWork"], ranges: ["Language", "Text"] },
  headline: { domains: ["CreativeWork"], ranges: ["Text"] },
  image: { domains: ["Thing"], ranges: ["ImageObject", "URL"] },
  datePublished: { domains: ["CreativeWork"], ranges: ["Date", "DateTime"] },
  author: { domains: ["CreativeWork"], ranges: ["Organization", "Person"] },
  mainEntityOfPage: { domains: ["Thing"], ranges: ["CreativeWork", "URL"] },
  streetAddress: { domains: ["PostalAddress"], ranges: ["Text"] },
  addressLocality: { domains: ["PostalAddress"], ranges: ["Text"] },
  addressRegion: { domains: ["PostalAddress"], ranges: ["Text"] },
  postalCode: { domains: ["PostalAddress"], ranges: ["Text"] },
  addressCountry: { domains: ["PostalAddress"], ranges: ["Country", "Text"] },
  itemListElement: { domains: ["ItemList"], ranges: ["ListItem", "Thing", "Text"] },
  position: { domains: ["ListItem"], ranges: ["Integer", "Text"] },
  item: { domains: ["ListItem"], ranges: ["Thing"] },
  mainEntity: { domains: ["Thing"], ranges: ["Question", "Thing"] },
  acceptedAnswer: { domains: ["Question"], ranges: ["Answer", "Thing"] },
  text: { domains: ["Answer"], ranges: ["Text", "TextObject"] },
};

const fixtureOptions = { logoUrl: "https://www.1stnmb.com/assets/test-logo.png" };
const indexablePaths = [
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

function isSubtype(actual: string, expected: string): boolean {
  if (actual === expected) return true;
  return types[actual]?.parents.some((parent) => isSubtype(parent, expected)) ?? false;
}

function nodeTypes(value: Record<string, unknown>): string[] {
  const valueType = value["@type"];
  return Array.isArray(valueType)
    ? valueType.filter((item): item is string => typeof item === "string")
    : typeof valueType === "string"
      ? [valueType]
      : [];
}

function typeMatches(value: unknown, ranges: string[], references: Map<string, string[]>): boolean {
  if (typeof value === "string") {
    return ranges.some((range) => {
      if (range === "URL") return /^https?:\/\//.test(value);
      if (range === "Thing") return /^https?:\/\//.test(value);
      if (range === "Date") return /^\d{4}-\d{2}-\d{2}$/.test(value);
      if (range === "DateTime") return /^\d{4}-\d{2}-\d{2}T/.test(value);
      if (range === "Text" || range === "Language") return true;
      return false;
    });
  }
  if (typeof value === "number") {
    return ranges.includes("Number") || ranges.includes("Integer");
  }
  if (!value || typeof value !== "object") return false;

  const object = value as Record<string, unknown>;
  const objectTypes = nodeTypes(object);
  if (objectTypes.length > 0) {
    return objectTypes.some((actual) =>
      ranges.some((expected) => isSubtype(actual, expected)),
    );
  }
  if (typeof object["@id"] === "string") {
    const referencedTypes = references.get(object["@id"]) ?? [];
    return referencedTypes.length === 0
      ? ranges.includes("Thing") || ranges.includes("CreativeWork") || ranges.includes("Organization")
      : referencedTypes.some((actual) =>
          ranges.some((expected) => isSubtype(actual, expected)),
        );
  }
  return false;
}

function validateNode(
  value: Record<string, unknown>,
  references: Map<string, string[]>,
  path: string,
): void {
  const valueTypes = nodeTypes(value);
  assert.ok(valueTypes.length > 0, `${path} must have an official @type`);
  assert.ok(valueTypes.every((valueType) => types[valueType]), `${path} uses unknown Schema.org type`);

  for (const [property, propertyValue] of Object.entries(value)) {
    if (property === "@id" || property === "@type") continue;
    const definition = properties[property];
    assert.ok(definition, `${path}.${property} is not in the checked Schema.org vocabulary`);
    assert.ok(
      valueTypes.some((valueType) =>
        definition.domains.some((domain) => isSubtype(valueType, domain)),
      ),
      `${path}.${property} has no valid domain for ${valueTypes.join(", ")}`,
    );

    const values = Array.isArray(propertyValue) ? propertyValue : [propertyValue];
    for (const [index, item] of values.entries()) {
      assert.ok(
        typeMatches(item, definition.ranges, references),
        `${path}.${property}[${index}] has no valid range (${definition.ranges.join(", ")})`,
      );
      if (item && typeof item === "object" && !Array.isArray(item) && nodeTypes(item as Record<string, unknown>).length > 0) {
        validateNode(item as Record<string, unknown>, references, `${path}.${property}[${index}]`);
      }
    }
  }
}

function validateDocument(document: JsonLdDocument): void {
  assert.equal(document["@context"], "https://schema.org");
  const graph = document["@graph"];
  assert.ok(Array.isArray(graph) && graph.length > 0);
  const references = new Map<string, string[]>();
  for (const [index, node] of graph.entries()) {
    if (typeof node["@id"] === "string") references.set(node["@id"], nodeTypes(node));
    validateNode(node, references, `@graph[${index}]`);
  }

  for (const node of graph.filter((item) => item["@type"] === "BreadcrumbList")) {
    const items = node.itemListElement;
    assert.ok(Array.isArray(items) && items.length > 0, "BreadcrumbList requires itemListElement");
    for (const item of items) {
      assert.equal(item["@type"], "ListItem");
      assert.equal(typeof item.position, "number");
      assert.ok(Number.isInteger(item.position) && item.position > 0);
      assert.equal(typeof item.name, "string");
    assert.match(String(item.item), /^https:\/\/www\.1stnmb\.com\//);
    }
  }
}

test("all emitted nodes and properties match the official Schema.org domains/ranges", () => {
  for (const path of indexablePaths) {
    const document = getJsonLdDocument(path, fixtureOptions);
    assert.ok(document, path);
    validateDocument(document);
  }
});

test("homepage organization includes Google identity fields and a resolved logo", () => {
  const document = getJsonLdDocument("/", fixtureOptions);
  assert.ok(document);
  const organization = document["@graph"].find((node) => node["@type"] === "FinancialService");
  assert.ok(organization);
  for (const property of ["name", "url", "logo", "description"]) {
    assert.ok(organization[property], `FinancialService requires ${property}`);
  }
  assert.match(String(organization.description), /mortgage and real-estate financing broker in California/);
  assert.match(String(organization.description), /eligible lending partners/);
  assert.equal(organization.logo, fixtureOptions.logoUrl);
});
