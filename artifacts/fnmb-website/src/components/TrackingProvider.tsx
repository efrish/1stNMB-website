import { useEffect } from "react";
import { useLocation, useSearch } from "wouter";

export interface AttributionData {
  landingPath?: string;
  referrer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
}

export function parseAttribution(stored: string | null): AttributionData | null {
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    if (typeof parsed !== 'object' || parsed === null) return null;
    
    // validate structure and type to avoid malformed
    const safe: AttributionData = {};
    const keys: (keyof AttributionData)[] = [
      'landingPath', 'referrer', 'utm_source', 'utm_medium', 
      'utm_campaign', 'utm_term', 'utm_content'
    ];
    
    let hasValidKey = false;
    for (const key of keys) {
      if (typeof parsed[key] === 'string') {
        safe[key] = parsed[key].slice(0, key.startsWith("utm_") ? 200 : 500);
        hasValidKey = true;
      }
    }
    
    return hasValidKey ? safe : null;
  } catch {
    return null;
  }
}

export function updateAttribution(
  existing: AttributionData | null, 
  currentUrl: string, 
  referrerStr: string
): AttributionData {
  let url: URL;
  try {
    url = new URL(currentUrl, "http://localhost"); 
  } catch {
    url = new URL("http://localhost");
  }
  const params = url.searchParams;
  
  const newData: AttributionData = existing ? { ...existing } : {};
  
  if (!newData.landingPath) {
    newData.landingPath = url.pathname.slice(0, 500);
  }
  
  if (!newData.referrer && referrerStr) {
    try {
      const refUrl = new URL(referrerStr);
      newData.referrer = (refUrl.origin + refUrl.pathname).slice(0, 500);
    } catch {
      // Invalid referrers are optional telemetry, not inquiry data.
      delete newData.referrer;
    }
  }
  
  const campaignKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
  const hasExistingCampaign = campaignKeys.some(key => !!newData[key]);
  const hasNewCampaign = campaignKeys.some(key => !!params.get(key));
  
  if (!hasExistingCampaign && hasNewCampaign) {
    const source = params.get("utm_source");
    const medium = params.get("utm_medium");
    const campaign = params.get("utm_campaign");
    const term = params.get("utm_term");
    const content = params.get("utm_content");
    
    if (source) newData.utm_source = source.slice(0, 200);
    if (medium) newData.utm_medium = medium.slice(0, 200);
    if (campaign) newData.utm_campaign = campaign.slice(0, 200);
    if (term) newData.utm_term = term.slice(0, 200);
    if (content) newData.utm_content = content.slice(0, 200);
  }
  
  return newData;
}

export function TrackingProvider() {
  const [location] = useLocation();
  const search = useSearch();

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("fnmb_attribution");
      const existing = parseAttribution(stored);
      
      const updated = updateAttribution(
        existing, 
        window.location.href, 
        document.referrer
      );

      sessionStorage.setItem("fnmb_attribution", JSON.stringify(updated));
    } catch (error) {
      console.error("Tracking capture failed", error);
    }
  }, [location, search]);

  return null;
}