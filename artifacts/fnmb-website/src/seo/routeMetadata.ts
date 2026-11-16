import { HARD_MONEY_GUIDES } from "@/content/hardMoneyGuides";

export const SITE_URL = "https://www.1stnmb.com";
export const DEFAULT_IMAGE = `${SITE_URL}/opengraph.jpg`;

export type SeoConfig = {
  title: string;
  description: string;
  heading: string;
  canonicalPath?: string;
  robots?: string;
  type?: "website" | "article";
};

const routes: Record<string, SeoConfig> = {
  "/": {
    title: "1stNMB | Mortgage and Real Estate Financing",
    description:
      "Explore residential mortgage and real estate investment financing with 1stNMB. Speak with an experienced California mortgage broker about your options.",
    heading: "Your Path to Home Ownership Starts Here.",
  },
  "/about": {
    title: "About 1stNMB | Experienced Mortgage Guidance",
    description:
      "Learn about 1stNMB and our approach to responsive, case-by-case mortgage and real estate investment financing guidance.",
    heading: "About 1stNMB",
  },
  "/services": {
    title: "Loan Programs | 1stNMB Mortgage Solutions",
    description:
      "Review conventional, FHA, VA, refinancing, bridge, hard-money and investment-property financing options available through 1stNMB.",
    heading: "Loan Programs",
  },
  "/dscr-loans": {
    title: "DSCR Rental Property Purchase & Refinance Loans | 1stNMB",
    description:
      "Learn how DSCR financing reviews rental-property cash flow for California investment purchases and refinances. Request a case-by-case review with 1stNMB.",
    heading: "DSCR Loans for Rental Property Purchases and Refinances",
  },
  "/blog": {
    title: "Mortgage and Real Estate Insights | 1stNMB",
    description:
      "Read mortgage, real estate financing and investment-property insights from 1stNMB.",
    heading: "Mortgage Insights",
  },
  "/blog/navigating-interest-rates-2025": {
    title: "Navigating Interest Rates in 2025 | 1stNMB",
    description:
      "Learn how interest-rate conditions can affect mortgage planning, affordability and refinancing decisions.",
    heading: "Navigating Interest Rates in 2025: What Buyers Need to Know",
    type: "article",
  },
  "/contact": {
    title: "Contact 1stNMB | Discuss Your Financing Needs",
    description:
      "Contact 1stNMB in Woodland Hills, California to discuss mortgage or real estate investment financing needs.",
    heading: "Contact Us",
  },
  "/privacy-policy": {
    title: "Privacy Policy | 1stNMB",
    description:
      "Read the Privacy Policy for First Nationwide Mortgage Bankers (1stNMB).",
    heading: "Privacy Policy",
  },
  "/privacy": {
    title: "Privacy Policy | 1stNMB",
    description:
      "Read the Privacy Policy for First Nationwide Mortgage Bankers (1stNMB).",
    heading: "Privacy Policy",
    canonicalPath: "/privacy-policy",
  },
  "/terms-of-use": {
    title: "Terms of Use | 1stNMB",
    description:
      "Read the Terms of Use for First Nationwide Mortgage Bankers (1stNMB).",
    heading: "Terms of Use",
  },
  "/terms": {
    title: "Terms of Use | 1stNMB",
    description:
      "Read the Terms of Use for First Nationwide Mortgage Bankers (1stNMB).",
    heading: "Terms of Use",
    canonicalPath: "/terms-of-use",
  },
  "/accessibility": {
    title: "Accessibility Statement | 1stNMB",
    description:
      "Read the Accessibility Statement for First Nationwide Mortgage Bankers (1stNMB).",
    heading: "Accessibility Statement",
  },
  "/long-term-application": {
    title: "Residential Mortgage Application | 1stNMB",
    description:
      "Submit your initial residential mortgage information for review by a 1stNMB loan specialist.",
    heading: "Long-Term Mortgage Application",
    robots: "noindex,follow",
  },
  "/short-term-application": {
    title: "Bridge and Hard-Money Loan Request | 1stNMB",
    description:
      "Submit basic information about a business-purpose bridge or hard-money loan request for case-by-case review.",
    heading: "Business-Purpose Bridge & Hard Money Financing",
    robots: "noindex,follow",
  },
  "/hard-money-loans": {
    title: "Business-Purpose Hard Money & Bridge Financing | 1stNMB",
    description:
      "Explore business-purpose hard money and bridge financing solutions for real estate investors. Asset-based lending for purchases, renovations, and refinancing.",
    heading: "Business-Purpose Hard Money & Bridge Financing",
  },
  "/hard-money-inquiry": {
    title: "Hard Money Inquiry | 1stNMB",
    description: "Submit an inquiry for business-purpose hard money financing.",
    heading: "Hard Money & Bridge Loan Inquiry",
    robots: "noindex,follow",
  },
  "/dscr-inquiry": {
    title: "DSCR Rental Loan Inquiry | 1stNMB",
    description: "Share basic details about a non-owner-occupied rental-property purchase or refinance for DSCR loan review.",
    heading: "DSCR Rental Loan Inquiry",
    robots: "noindex,follow",
  },
  "/admin": {
    title: "Staff Administration | 1stNMB",
    description: "Authorized staff access for 1stNMB.",
    heading: "1stNMB Admin Dashboard",
    robots: "noindex,nofollow",
  },
};

for (const guide of HARD_MONEY_GUIDES) {
  routes[`/hard-money-loans/${guide.slug}`] = {
    title: guide.seoTitle,
    description: guide.description,
    heading: guide.h1,
    type: "article",
  };
}

export function normalizeSeoPath(location: string): string {
  const pathname = location.split(/[?#]/, 1)[0] || "/";
  if (pathname === "/") return "/";
  return `/${pathname.replace(/^\/+|\/+$/g, "")}`;
}

export function canonicalUrlForPath(location: string): string {
  const normalizedPath = normalizeSeoPath(location);
  return `${SITE_URL}${normalizedPath === "/" ? "/" : `${normalizedPath}/`}`;
}

export function getSeoConfigForPath(location: string): {
  normalizedPath: string;
  config: SeoConfig;
  found: boolean;
} {
  const normalizedPath = normalizeSeoPath(location);
  const config = routes[normalizedPath];

  return {
    normalizedPath,
    found: config !== undefined,
    config: config ?? {
      title: "Page Not Found | 1stNMB",
      description: "The requested page could not be found.",
      heading: "404 Page Not Found",
      robots: "noindex,nofollow",
    },
  };
}
