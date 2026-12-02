// Listify service worker: lets the app reopen without signal (inside a supermarket).
//
// - The home page and each list page are fetched from the network as usual; the last copy is
//   kept so it can be shown when there is no connection. Ticks made offline are stored by the
//   page itself (localStorage) and synced when the connection is back.
// - Build files (/_next/static, content-hashed) are kept once downloaded.
// Nothing is served from here while online, except build files, which never change.
const VERSION = "v1";
const PAGES = `listify-pages-${VERSION}`;
const STATIC = `listify-static-${VERSION}`;
const MAX_PAGES = 20;
const MAX_STATIC = 250;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("listify-") && name !== PAGES && name !== STATIC) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  // sent on sign-out: the saved pages belong to the person who was signed in
  if (event.data === "clear") event.waitUntil(caches.delete(PAGES));
  // the app asks for the page it's showing to be saved (in-app navigation doesn't come through here)
  if (event.data?.type === "save-page" && typeof event.data.path === "string") {
    const url = new URL(event.data.path, self.location.origin);
    if (url.origin === self.location.origin && offlinePage(url)) event.waitUntil(savePage(url).catch(() => {}));
  }
});

async function savePage(url) {
  const res = await fetch(url.href, { credentials: "same-origin", headers: { accept: "text/html" } });
  await keep(url, res);
}

/** pages worth keeping for offline use: home and individual lists */
function offlinePage(url) {
  return url.pathname === "/" || /^\/lists\/[0-9a-f-]{36}$/.test(url.pathname);
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const req of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(req);
}

/** Save a page response for offline use (only a real page: a redirect to /login means signed out). */
async function keep(url, res) {
  if (!res.ok || res.redirected || res.type !== "basic") return;
  if (!(res.headers.get("content-type") || "").includes("text/html")) return;
  const key = url.origin + url.pathname;
  const cache = await caches.open(PAGES);
  await cache.delete(key); // re-adding moves it to the end (newest)
  await cache.put(key, res);
  await trim(PAGES, MAX_PAGES);
}

async function networkFirstPage(request, url) {
  const key = url.origin + url.pathname; // ignore query strings
  try {
    const res = await fetch(request);
    await keep(url, res.clone());
    return res;
  } catch {
    const cached = await caches.match(key, { cacheName: PAGES });
    return cached || offlineResponse();
  }
}

async function cacheFirstStatic(request) {
  const cached = await caches.match(request, { cacheName: STATIC });
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(STATIC);
    await cache.put(request, res.clone());
    trim(STATIC, MAX_STATIC);
  }
  return res;
}

function offlineResponse() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Offline · Listify</title>
<style>
  :root { color-scheme: light dark; --bg: #fff; --fg: #0a0a0a; --muted: #737373; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0a0a0a; --fg: #fafafa; --muted: #a3a3a3; } }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: var(--bg);
    color: var(--fg); font: 16px/1.5 -apple-system, system-ui, sans-serif; text-align: center; padding: 16px; }
  p { color: var(--muted); margin: 8px 0 20px; }
  a { color: inherit; font-weight: 600; }
</style></head><body><main>
<h1 style="font-size:20px;margin:0">No connection</h1>
<p>This page hasn't been opened on this phone before, so it isn't available offline.<br>
Lists you've opened before still work.</p>
<a href="/">Go to my lists</a>
</main></body></html>`;
  return new Response(html, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase etc. go straight to the network

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirstStatic(request));
  } else if (request.mode === "navigate") {
    if (offlinePage(url)) event.respondWith(networkFirstPage(request, url));
    else event.respondWith(fetch(request).catch(offlineResponse));
  }
});
