"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { resyncPush } from "@/lib/push-client";

const ENABLED = process.env.NODE_ENV === "production";

/** Pages kept for offline use; must match offlinePage() in public/sw.js */
const OFFLINE_PAGE = /^\/$|^\/lists\/[0-9a-f-]{36}$/;

/** Ask the service worker to save the current page as it is now. */
function saveForOffline(path: string) {
  if (navigator.onLine && OFFLINE_PAGE.test(path)) {
    navigator.serviceWorker?.controller?.postMessage({ type: "save-page", path });
  }
}

/**
 * Registers /sw.js (production only) so lists you've opened reopen without signal. Moving between
 * pages in the app doesn't reload them, so the worker never sees those pages on its own: each one
 * is saved when opened, and again when you leave the app (so the copy has your latest ticks).
 */
export function ServiceWorker() {
  const path = usePathname();
  const router = useRouter();

  // a tapped notification: the service worker asks the open app to show its page
  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const url = e.data?.type === "open" ? e.data.url : null;
      if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//")) router.push(url);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => { if (!window.location.pathname.startsWith("/login")) resyncPush(); })
      .catch(() => {});
    // first visit: the worker takes over a moment after the page loaded, so save the page then
    const onTakeover = () => saveForOffline(window.location.pathname);
    navigator.serviceWorker.addEventListener("controllerchange", onTakeover);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onTakeover);
  }, []);

  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    saveForOffline(path);
    const onHide = () => { if (document.visibilityState === "hidden") saveForOffline(path); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [path]);

  return null;
}

/** On sign-out: forget pages and unsent ticks saved on this phone. */
export async function clearOfflineData(): Promise<void> {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("listify:")) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
  try {
    navigator.serviceWorker?.controller?.postMessage("clear");
    if ("caches" in window) {
      for (const name of await caches.keys()) if (name.startsWith("listify-pages-")) await caches.delete(name);
    }
  } catch {
    /* ignore */
  }
}
