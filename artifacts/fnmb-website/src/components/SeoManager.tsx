import { useEffect } from "react";
import { useLocation } from "wouter";
import {
  DEFAULT_IMAGE,
  canonicalUrlForPath,
  getSeoConfigForPath,
} from "@/seo/routeMetadata";

export { getSeoConfigForPath } from "@/seo/routeMetadata";

function upsertMeta(
  doc: Document,
  selector: string,
  attributes: Record<string, string>,
) {
  let element = doc.head.querySelector<HTMLMetaElement>(selector);

  if (!element) {
    element = doc.createElement("meta");
    doc.head.appendChild(element);
  }

  Object.entries(attributes).forEach(([name, value]) => {
    element?.setAttribute(name, value);
  });
}

function upsertCanonical(doc: Document, url: string) {
  let element = doc.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );

  if (!element) {
    element = doc.createElement("link");
    element.rel = "canonical";
    doc.head.appendChild(element);
  }

  element.href = url;
}

export function syncSeoMetadata(doc: Document, location: string) {
  const { normalizedPath, config, found } = getSeoConfigForPath(location);
  const canonicalUrl = canonicalUrlForPath(
    config.canonicalPath ?? normalizedPath,
  );

  doc.title = config.title;
  upsertMeta(doc, 'meta[name="description"]', {
    name: "description",
    content: config.description,
  });
  upsertMeta(doc, 'meta[name="robots"]', {
    name: "robots",
    content: config.robots ?? "index,follow",
  });
  upsertMeta(doc, 'meta[property="og:title"]', {
    property: "og:title",
    content: config.title,
  });
  upsertMeta(doc, 'meta[property="og:description"]', {
    property: "og:description",
    content: config.description,
  });
  upsertMeta(doc, 'meta[property="og:type"]', {
    property: "og:type",
    content: config.type ?? "website",
  });
  if (found) {
    upsertMeta(doc, 'meta[property="og:url"]', {
      property: "og:url",
      content: canonicalUrl,
    });
  } else {
    doc.head.querySelector('meta[property="og:url"]')?.remove();
  }
  upsertMeta(doc, 'meta[property="og:image"]', {
    property: "og:image",
    content: DEFAULT_IMAGE,
  });
  upsertMeta(doc, 'meta[property="og:site_name"]', {
    property: "og:site_name",
    content: "1stNMB",
  });
  upsertMeta(doc, 'meta[name="twitter:card"]', {
    name: "twitter:card",
    content: "summary_large_image",
  });
  upsertMeta(doc, 'meta[name="twitter:title"]', {
    name: "twitter:title",
    content: config.title,
  });
  upsertMeta(doc, 'meta[name="twitter:description"]', {
    name: "twitter:description",
    content: config.description,
  });
  upsertMeta(doc, 'meta[name="twitter:image"]', {
    name: "twitter:image",
    content: DEFAULT_IMAGE,
  });
  if (found) {
    upsertCanonical(doc, canonicalUrl);
  } else {
    doc.head.querySelector('link[rel="canonical"]')?.remove();
  }
}

export function SeoManager() {
  const [location] = useLocation();

  useEffect(() => {
    syncSeoMetadata(document, location);
  }, [location]);

  return null;
}
