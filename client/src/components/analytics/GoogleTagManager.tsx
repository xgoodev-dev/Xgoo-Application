import { useEffect, useRef } from "react";
import { useLocation } from "wouter";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * GTM container GTM-WQ3JCQHQ is loaded from index.html <head> on every page.
 * This pushes a page_view on client-side route changes so the container sees SPA navigations.
 */
export function GoogleTagManager() {
  const [location] = useLocation();
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !Array.isArray(window.dataLayer)) return;
    if (lastPathRef.current === location) return;
    const isFirstLoad = lastPathRef.current === null;
    lastPathRef.current = location;
    if (isFirstLoad) return;
    window.dataLayer.push({
      event: "page_view",
      page_path: location,
    });
  }, [location]);

  return null;
}
