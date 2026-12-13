// Minimal offline support: the app's own files are cached as they load, so
// saved recipes still open with no signal (e.g. in a basement kitchen).
// Requests to other sites (the Claude API) are never cached.
const CACHE = "recipe-builder-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      // Clear out update checks saved by earlier versions of this file.
      .then(() => caches.open(CACHE))
      .then((c) => c.keys().then((reqs) => Promise.all(reqs.filter((r) => new URL(r.url).search).map((r) => c.delete(r)))))
      .catch(() => {})
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // Network first so updates show up right away; fall back to the cache offline.
  event.respondWith(
    fetch(req)
      .then(async (res) => {
        if (res.ok) {
          // Requests with a query (e.g. the update check, version.json?t=…) are never the same twice.
          if (!url.search) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }
        // After an update, a page that's still open asks for the old version's files,
        // which are gone from the server. The copy saved here keeps that page working.
        // Only for a missing file: pages and redirects go to the browser as they are.
        if (res.status === 404 && req.mode !== "navigate") return (await caches.match(req)) || res;
        return res;
      })
      .catch(async () => {
        const hit = (await caches.match(req)) || (req.mode === "navigate" ? await caches.match("./") : undefined);
        return hit || Response.error();
      }),
  );
});
