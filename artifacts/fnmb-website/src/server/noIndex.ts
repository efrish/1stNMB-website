import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

export const WEBSITE_NO_ROBOTS_HEADER = "noindex, nofollow";

type NextFunction = (error?: unknown) => void;
type HeaderRequest = Pick<IncomingMessage, "url">;
type HeaderResponse = Pick<ServerResponse, "setHeader">;

/**
 * URL paths that are currently private or contain a submitted inquiry. Keep
 * this list route-specific: adding a global noindex header would also hide
 * public contact, legal, and educational pages from search.
 */
const PRIVATE_EXACT_PATHS = new Set([
  "/long-term-application",
  "/short-term-application",
  "/hard-money-inquiry",
  "/dscr-inquiry",
]);

const PRIVATE_ROUTE_FAMILY_PREFIXES = ["/admin", "/private", "/dashboard"];
const CONFIRMATION_SUFFIXES =
  "(?:confirmation|confirmed|success|complete|completed|thank-you)";

function safelyDecodePath(pathname: string): string {
  try {
    // Decode once so both `/admin%2Fusers` and ordinary route paths are
    // covered, without repeatedly decoding attacker-controlled input.
    return decodeURIComponent(pathname);
  } catch {
    // A malformed escape still gets the conservative raw-path check below.
    return pathname;
  }
}

function normalizedPathFromUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "/";

  let pathname: string;
  try {
    pathname = new URL(rawUrl, "http://vite.local").pathname;
  } catch {
    // Connect normally supplies an origin-form URL. If a malformed request
    // reaches this middleware, strip the query and continue safely.
    pathname = rawUrl.split("?", 1)[0] ?? "/";
  }

  const decodedPath = safelyDecodePath(pathname);
  const withoutTrailingSlash =
    decodedPath.length > 1 ? decodedPath.replace(/\/+$/, "") : decodedPath;
  return withoutTrailingSlash || "/";
}

function hasPrivatePrefix(pathname: string): boolean {
  const lowerPath = pathname.toLowerCase();
  return PRIVATE_ROUTE_FAMILY_PREFIXES.some(
    (prefix) => lowerPath === prefix || lowerPath.startsWith(`${prefix}/`),
  );
}

function isInquiryOrApplicationConfirmationPath(pathname: string): boolean {
  const lowerPath = pathname.toLowerCase();
  return (
    new RegExp(
      `^/(?:application|applications|inquiry|inquiries|long-term-application|short-term-application|hard-money-inquiry)-${CONFIRMATION_SUFFIXES}$`,
      "i",
    ).test(lowerPath) ||
    new RegExp(
      `^/(?:application|applications|inquiry|inquiries|long-term-application|short-term-application|hard-money-inquiry)/${CONFIRMATION_SUFFIXES}$`,
      "i",
    ).test(lowerPath) ||
    /^\/(?:confirmation|success|thank-you)\/(?:application|inquiry)(?:\/|$)/i.test(
      lowerPath,
    )
  );
}

/**
 * Returns the route-level X-Robots-Tag value for a request URL.
 *
 * The API has its own Express middleware because it is a separate service.
 * This function is intentionally limited to private website route families;
 * `/contact`, legal pages, and all other public content return undefined.
 */
export function robotsHeaderForWebsiteUrl(
  rawUrl: string | undefined,
): string | undefined {
  const pathname = normalizedPathFromUrl(rawUrl);
  const lowerPath = pathname.toLowerCase();

  if (
    PRIVATE_EXACT_PATHS.has(lowerPath) ||
    hasPrivatePrefix(pathname) ||
    isInquiryOrApplicationConfirmationPath(pathname) ||
    lowerPath === "/api" ||
    lowerPath.startsWith("/api/")
  ) {
    return WEBSITE_NO_ROBOTS_HEADER;
  }

  return undefined;
}

/**
 * Connect middleware shared by Vite's development and preview servers.
 *
 * It is registered immediately from each Vite hook (rather than returned
 * from `configureServer`) so it runs before Vite's fallback and error
 * handlers. Static production hosting does not execute Vite middleware.
 */
export function noIndexWebsiteMiddleware(
  req: HeaderRequest,
  res: HeaderResponse,
  next: NextFunction,
): void {
  const header = robotsHeaderForWebsiteUrl(req.url);
  if (header) res.setHeader("X-Robots-Tag", header);
  next();
}

export function noIndexWebsitePlugin(): Plugin {
  return {
    name: "fnmb-route-noindex-headers",
    configureServer(server) {
      server.middlewares.use(noIndexWebsiteMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(noIndexWebsiteMiddleware);
    },
  };
}