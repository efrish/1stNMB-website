/**
 * Route-aware JSON-LD data for the public, indexable pages.
 *
 * This intentionally has no relationship to SeoManager's metadata values. The
 * page metadata is existing behavior; this module only describes structured
 * data that is supported by the content currently rendered on each route.
 */

import {
  HARD_MONEY_GUIDES,
  HARD_MONEY_GUIDE_PATHS,
  type HardMoneyGuide,
} from "@/content/hardMoneyGuides";

// Keep structured-data URLs aligned with SeoManager, the generated HTML,
// sitemap, and robots.txt canonical origin and trailing-slash policy.
export const CANONICAL_ORIGIN = "https://www.1stnmb.com";
export const ORGANIZATION_ID = `${CANONICAL_ORIGIN}/#organization`;
export const WEBSITE_ID = `${CANONICAL_ORIGIN}/#website`;

const COMPANY_DRE_URL =
  "https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01875449";
const INDIVIDUAL_DRE_URL =
  "https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01252271";
const NMLS_URL = "https://www.nmlsconsumeraccess.org/";

const COMPANY_DRE_PROPERTY_ID = `${CANONICAL_ORIGIN}/#company-dre-corporation-license-01875449`;
const COMPANY_NMLS_PROPERTY_ID = `${CANONICAL_ORIGIN}/#company-nmls-id-327221`;
const EDWARD_DRE_PROPERTY_ID = `${CANONICAL_ORIGIN}/#edward-dre-broker-license-01252271`;
const EDWARD_NMLS_PROPERTY_ID = `${CANONICAL_ORIGIN}/#edward-nmls-individual-id-1345213`;

const californiaArea = () => ({
  "@type": "AdministrativeArea",
  name: "California",
});

const companyDreIdentifier = () => ({
  "@type": "PropertyValue",
  "@id": COMPANY_DRE_PROPERTY_ID,
  propertyID: "California DRE Corporation License",
  value: "01875449",
  url: COMPANY_DRE_URL,
});

const companyNmlsIdentifier = () => ({
  "@type": "PropertyValue",
  "@id": COMPANY_NMLS_PROPERTY_ID,
  propertyID: "NMLS Company ID",
  value: "327221",
  url: NMLS_URL,
});

export function normalizeJsonLdPath(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0] || "/";
  if (pathname === "/") return "/";
  return `/${pathname.replace(/^\/+|\/+$/g, "")}`;
}

export function canonicalUrlForPath(path: string): string {
  const normalizedPath = normalizeJsonLdPath(path);
  return `${CANONICAL_ORIGIN}${normalizedPath === "/" ? "/" : `${normalizedPath}/`}`;
}

export type JsonLdOptions = {
  /**
   * Resolved by the React manager from the same source asset used by the
   * visible Navbar/Footer logo. Keeping this injectable keeps this pure module
   * usable by Node tests, which cannot import image modules.
   */
  logoUrl?: string;
};

export function getOrganizationNode(
  options: JsonLdOptions = {},
): Record<string, unknown> {
  const organization: Record<string, unknown> = {
    "@type": "FinancialService",
    "@id": ORGANIZATION_ID,
    name: "1stNMB",
    legalName: "Pacific Inter Capital Investment Solutions, Inc.",
    alternateName: "First Nationwide Mortgage Bankers",
    description:
      "1stNMB is a mortgage and real-estate financing broker in California, offering financing guidance for homebuyers and real-estate investors. Investment property financing outside California is potentially available only through eligible lending partners and is subject to property, lender, state, licensing, and underwriting requirements.",
    url: `${CANONICAL_ORIGIN}/`,
    telephone: "+1-818-371-1665",
    email: "info@1stnmb.com",
    address: {
      "@type": "PostalAddress",
      streetAddress: "21900 Burbank Blvd., #205",
      addressLocality: "Woodland Hills",
      addressRegion: "CA",
      postalCode: "91367",
      addressCountry: "US",
    },
    areaServed: californiaArea(),
    identifier: [companyDreIdentifier(), companyNmlsIdentifier()],
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer service",
        telephone: "+1-818-371-1665",
        email: "info@1stnmb.com",
        areaServed: californiaArea(),
      },
    ],
  };

  if (options.logoUrl) {
    organization.logo = options.logoUrl;
  }

  return organization;
}

function getEdwardNode(): Record<string, unknown> {
  return {
    "@type": "Person",
    "@id": `${CANONICAL_ORIGIN}/#edward-frish`,
    name: "Edward Frish",
    jobTitle: "President / Broker / Owner",
    worksFor: { "@id": ORGANIZATION_ID },
    identifier: [
      {
        "@type": "PropertyValue",
        "@id": EDWARD_DRE_PROPERTY_ID,
        propertyID: "California DRE Broker License",
        value: "01252271",
        url: INDIVIDUAL_DRE_URL,
      },
      {
        "@type": "PropertyValue",
        "@id": EDWARD_NMLS_PROPERTY_ID,
        propertyID: "NMLS Individual ID",
        value: "1345213",
        url: NMLS_URL,
      },
    ],
  };
}

type Breadcrumb = {
  name: string;
  path: string;
};

const breadcrumbsByPath: Record<string, Breadcrumb[]> = {
  "/about": [
    { name: "Home", path: "/" },
    { name: "About Us", path: "/about" },
  ],
  "/services": [
    { name: "Home", path: "/" },
    { name: "Loan Programs", path: "/services" },
  ],
  "/dscr-loans": [
    { name: "Home", path: "/" },
    { name: "DSCR Loans", path: "/dscr-loans" },
  ],
  "/blog": [
    { name: "Home", path: "/" },
    { name: "Mortgage Insights", path: "/blog" },
  ],
  "/blog/navigating-interest-rates-2025": [
    { name: "Home", path: "/" },
    { name: "Mortgage Insights", path: "/blog" },
    {
      name: "Navigating Interest Rates in 2025: What Buyers Need to Know",
      path: "/blog/navigating-interest-rates-2025",
    },
  ],
  "/contact": [
    { name: "Home", path: "/" },
    { name: "Contact Us", path: "/contact" },
  ],
  "/hard-money-loans": [
    { name: "Home", path: "/" },
    { name: "Hard Money Loans", path: "/hard-money-loans" },
  ],
};

for (const guide of HARD_MONEY_GUIDES) {
  breadcrumbsByPath[`/hard-money-loans/${guide.slug}`] = [
    { name: "Home", path: "/" },
    { name: "Hard Money Loans", path: "/hard-money-loans" },
    { name: guide.h1, path: `/hard-money-loans/${guide.slug}` },
  ];
}

function getBreadcrumbNode(path: string): Record<string, unknown> | null {
  const breadcrumbs = breadcrumbsByPath[path];
  if (!breadcrumbs) return null;

  return {
    "@type": "BreadcrumbList",
    "@id": `${canonicalUrlForPath(path)}#breadcrumb`,
    itemListElement: breadcrumbs.map((breadcrumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: breadcrumb.name,
      item: canonicalUrlForPath(breadcrumb.path),
    })),
  };
}

type ServiceDefinition = {
  id: string;
  name: string;
  description: string;
};

const services: ServiceDefinition[] = [
  {
    id: "long-term-mortgages",
    name: "Long Term Mortgages",
    description:
      "Explore Conventional, FHA, VA, and USDA programs with fixed or adjustable structures for primary residences, subject to eligibility, underwriting, and lender availability.",
  },
  {
    id: "short-term-bridge-loans",
    name: "Short Term / Bridge Loans",
    description:
      "Bridge financing may support fix-and-flips, renovations, or auction purchases, with structure and terms determined by the property, program, and underwriting.",
  },
  {
    id: "refinancing",
    name: "Refinancing",
    description:
      "Review whether refinancing could change your loan term, payment structure, or access to home equity. Approval, savings, and future availability are not guaranteed.",
  },
  {
    id: "investment-property-loans",
    name: "Investment Property Loans",
    description:
      "Real-estate financing options for investors may consider property cash flow, including DSCR, along with applicable lender and program requirements.",
  },
  {
    id: "hard-money-loans",
    name: "Hard Money Loans",
    description:
      "Specialized short-term bridge financing secured by real estate that may suit investors seeking flexible, asset-based structures and business-purpose underwriting.",
  },
];

function getServiceNode(
  service: ServiceDefinition,
  pagePath: string,
): Record<string, unknown> {
  return {
    "@type": "Service",
    "@id": `${CANONICAL_ORIGIN}/#service-${service.id}`,
    name: service.name,
    serviceType: service.name,
    description: service.description,
    provider: { "@id": ORGANIZATION_ID },
    areaServed: californiaArea(),
    url: canonicalUrlForPath(pagePath),
  };
}

function getFaqNode(
  guide: HardMoneyGuide,
  pagePath: string,
): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    "@id": `${canonicalUrlForPath(pagePath)}#faq`,
    url: canonicalUrlForPath(pagePath),
    mainEntity: guide.faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

function getPageNode(
  path: string,
  pageType: string,
  name: string,
  description: string,
): Record<string, unknown> {
  const canonicalUrl = canonicalUrlForPath(path);
  return {
    "@type": pageType,
    "@id": `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name,
    description,
    isPartOf: { "@id": WEBSITE_ID },
    publisher: { "@id": ORGANIZATION_ID },
    inLanguage: "en-US",
  };
}

function getBasePageGraph(
  path: string,
  options: JsonLdOptions = {},
): Record<string, unknown>[] {
  switch (path) {
    case "/":
      return [
        getOrganizationNode(options),
        {
          "@type": "WebSite",
          "@id": WEBSITE_ID,
          url: `${CANONICAL_ORIGIN}/`,
          name: "1stNMB",
          publisher: { "@id": ORGANIZATION_ID },
          inLanguage: "en-US",
        },
        getPageNode(
          path,
          "WebPage",
          "1stNMB | Mortgage and Real Estate Financing",
          "Mortgage and real-estate financing options shaped around your goals. Whether you're buying a home or investing in real estate, we can help you review available paths.",
        ),
      ];
    case "/about":
      return [
        getPageNode(
          path,
          "AboutPage",
          "About 1stNMB",
          "Helping homebuyers and real-estate investors navigate mortgage financing with clear, responsive guidance.",
        ),
        getEdwardNode(),
      ];
    case "/services":
      return [
        getPageNode(
          path,
          "CollectionPage",
          "Loan Programs",
          "Mortgage and real-estate financing options for California borrowers, shaped around your goals and subject to eligibility and underwriting.",
        ),
        ...services.map((service) => getServiceNode(service, path)),
      ];
    case "/blog":
      return [
        getPageNode(
          path,
          "CollectionPage",
          "Mortgage Insights",
          "General information on mortgage programs, homebuying, and real-estate financing from the 1stNMB editorial team.",
        ),
      ];
    case "/blog/navigating-interest-rates-2025": {
      const canonicalUrl = canonicalUrlForPath(path);
      return [
        getPageNode(
          path,
          "WebPage",
          "Navigating Interest Rates in 2025: What Buyers Need to Know",
          "A general overview of factors borrowers may consider when reviewing mortgage financing and interest-rate options.",
        ),
        {
          "@type": "BlogPosting",
          "@id": `${canonicalUrl}#article`,
          url: canonicalUrl,
          headline:
            "Navigating Interest Rates in 2025: What Buyers Need to Know",
          description:
            "A general overview of factors borrowers may consider when reviewing mortgage financing and interest-rate options.",
          image: `${CANONICAL_ORIGIN}/images/blog-2.png`,
          datePublished: "2024-10-12",
          author: {
            "@type": "Organization",
            name: "1stNMB Editorial Team",
          },
          publisher: { "@id": ORGANIZATION_ID },
          mainEntityOfPage: { "@id": `${canonicalUrl}#webpage` },
          inLanguage: "en-US",
        },
      ];
    }
    case "/dscr-loans":
      return [
        getPageNode(
          path,
          "WebPage",
          "DSCR Loans for Rental Property Purchases and Refinances",
          "How DSCR financing may review rental-property cash flow for investment purchases and refinances, subject to lender and program requirements.",
        ),
        getServiceNode(
          services.find((item) => item.id === "investment-property-loans")!,
          path,
        ),
      ];
    case "/contact":
      return [
        getPageNode(
          path,
          "ContactPage",
          "Contact Us",
          "Our mortgage and real-estate financing team can review your goals, answer your questions, and guide you through the process.",
        ),
      ];
    case "/hard-money-loans": {
      const service = {
        id: "hard-money-loans",
        name: "Hard Money Loans",
        description:
          "1stNMB is a California mortgage and real-estate financing broker—not a bank or direct lender. We help real-estate investors explore business-purpose hard-money and bridge financing for investment-property acquisitions, refinances, and renovations.",
      };
      return [
        getPageNode(
          path,
          "WebPage",
          "Business-Purpose Hard Money & Bridge Financing",
          "1stNMB helps real-estate investors explore business-purpose hard-money and bridge financing for investment-property acquisitions, refinances, and renovations.",
        ),
        getServiceNode(service, path),
      ];
    }
    default:
      if (path.startsWith("/hard-money-loans/")) {
        const slug = path.replace(/^\/hard-money-loans\//, "");
        const guide = HARD_MONEY_GUIDES.find((item) => item.slug === slug);
        if (!guide) return [];

        const service = {
          id: `hard-money-guide-${guide.slug}`,
          name: guide.h1,
          description: guide.description,
        };
        return [
          getPageNode(path, "Article", guide.h1, guide.description),
          getServiceNode(service, path),
          getFaqNode(guide, path),
        ];
      }
      return [];
  }
}

const indexablePaths = new Set([
  "/",
  "/about",
  "/services",
  "/blog",
  "/blog/navigating-interest-rates-2025",
  "/contact",
  "/hard-money-loans",
  "/dscr-loans",
  ...HARD_MONEY_GUIDE_PATHS,
]);

export function isJsonLdIndexablePath(path: string): boolean {
  return indexablePaths.has(normalizeJsonLdPath(path));
}

export type JsonLdDocument = {
  "@context": "https://schema.org";
  "@graph": Record<string, unknown>[];
};

export function getJsonLdDocument(
  path: string,
  options: JsonLdOptions = {},
): JsonLdDocument | null {
  const normalizedPath = normalizeJsonLdPath(path);
  if (!indexablePaths.has(normalizedPath)) return null;

  const graph = getBasePageGraph(normalizedPath, options);
  const breadcrumb = getBreadcrumbNode(normalizedPath);
  if (breadcrumb) graph.push(breadcrumb);

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
