"use client";

import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type AnalyticsTagsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string } | null;
};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: unknown;
};

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    const tags = (siteConfig as unknown as { analyticsTags?: AnalyticsTagsConfig }).analyticsTags;
    if (!tags) return;

    const w = window as AnalyticsWindow;

    const hasScript = (src: string) =>
      Array.from(document.scripts).some((existing) => existing.src === src);

    const appendScript = (src: string, configure?: (script: HTMLScriptElement) => void): boolean => {
      if (hasScript(src)) return false;
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.defer = true;
      if (configure) configure(script);
      document.head.appendChild(script);
      return true;
    };

    const ga4 = typeof tags.ga4 === "string" ? tags.ga4.trim() : "";
    if (ga4) {
      const ga4Src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`;
      if (!hasScript(ga4Src)) {
        w.dataLayer = w.dataLayer || [];
        w.gtag = w.gtag || function () { w.dataLayer!.push(arguments); };
        w.gtag("js", new Date());
        w.gtag("config", ga4);
        appendScript(ga4Src);
      }
    }

    const clarity = typeof tags.clarity === "string" ? tags.clarity.trim() : "";
    if (clarity) {
      const claritySrc = `https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`;
      if (!hasScript(claritySrc)) {
        if (typeof w.clarity !== "function") {
          const clarityFn = function () {
            const fn = w.clarity as unknown as { q?: unknown[] };
            fn.q = fn.q || [];
            fn.q.push(arguments);
          };
          (clarityFn as unknown as { q?: unknown[] }).q = [];
          w.clarity = clarityFn;
        }
        appendScript(claritySrc);
      }
    }

    const gtm = typeof tags.gtm === "string" ? tags.gtm.trim() : "";
    if (gtm) {
      const gtmSrc = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`;
      if (!hasScript(gtmSrc)) {
        w.dataLayer = w.dataLayer || [];
        w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
        appendScript(gtmSrc);
      }
    }

    const cloudflareToken = typeof tags.cloudflare === "string" ? tags.cloudflare.trim() : "";
    if (cloudflareToken) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", (script) => {
        script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflareToken }));
      });
    }

    const plausible = tags.plausible;
    if (plausible && plausible.src && plausible.domain) {
      try {
        const parsed = new URL(plausible.src);
        if (parsed.protocol === "https:" && typeof plausible.domain === "string") {
          appendScript(plausible.src, (script) => {
            script.setAttribute("data-domain", plausible.domain as string);
          });
        }
      } catch {
        // Invalid Plausible URL: skip the tag.
      }
    }
  }, []);

  return null;
}
