import {
  CANONICAL_ORIGIN,
  getJsonLdDocument,
  type JsonLdOptions,
} from "@/components/jsonld";

export const JSON_LD_SCRIPT_ID = "fnmb-jsonld";
export const JSON_LD_DATA_ATTRIBUTE = "data-fnmb-jsonld";

export function resolveCanonicalAssetUrl(assetPath: string): string {
  const resolved = new URL(assetPath, `${CANONICAL_ORIGIN}/`);
  return `${CANONICAL_ORIGIN}${resolved.pathname}${resolved.search}${resolved.hash}`;
}

/**
 * JSON.stringify is not safe to place directly in an HTML script element:
 * controlled text can still contain a closing-script sequence in the future.
 * Escaping the characters that can terminate/escape a script keeps the
 * resulting text valid JSON while preventing script-element injection.
 */
export function serializeJsonLd(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new Error("Unable to serialize JSON-LD data");
  }

  return serialized
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Replace the one managed JSON-LD script on every client-side navigation.
 * This is exported separately so navigation cleanup can be tested without
 * mounting the application or importing a binary image asset.
 */
export function syncJsonLdScript(
  document: Document,
  path: string,
  options: JsonLdOptions = {},
): HTMLScriptElement | null {
  document.head
    .querySelectorAll(
      `script#${JSON_LD_SCRIPT_ID}, script[${JSON_LD_DATA_ATTRIBUTE}]`,
    )
    .forEach((script) => script.remove());

  const jsonLd = getJsonLdDocument(path, options);
  if (!jsonLd) return null;

  const script = document.createElement("script");
  script.id = JSON_LD_SCRIPT_ID;
  script.setAttribute(JSON_LD_DATA_ATTRIBUTE, "true");
  script.type = "application/ld+json";
  script.textContent = serializeJsonLd(jsonLd);
  document.head.appendChild(script);
  return script;
}