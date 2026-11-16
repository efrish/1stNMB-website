import { useEffect } from "react";
import { useLocation } from "wouter";
import logoAsset from "@assets/fnmb-icon.png";
import {
  resolveCanonicalAssetUrl,
  syncJsonLdScript,
} from "@/components/JsonLdScript";

export function JsonLdManager() {
  const [location] = useLocation();

  useEffect(() => {
    const script = syncJsonLdScript(document, location, {
      logoUrl: resolveCanonicalAssetUrl(logoAsset),
    });
    return () => script?.remove();
  }, [location]);

  return null;
}
