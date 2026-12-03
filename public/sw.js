// MarketBVI service worker. Kept deliberately small:
// - pages: always from the network; with no signal, a kept copy of check-in screens, else "No signal"
// - app files under /_next/static (names change with every release): cached once
// - data (/api) and sign-in (/auth) are never cached
// The order screen asks us to keep its check-in screens ("keep"), so a kitchen with no
// signal can still open them; the check-in itself is saved on the phone by the app.
const CACHE = "marketbvi-v2";
const PAGES = "marketbvi-pages-v2";
const OFFLINE = "/offline.html";
const KEEPABLE = /^\/buyer\/orders\/[^/]+\/check-in\/[^/]+$/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function keepPage(path) {
  if (!KEEPABLE.test(path)) return;
  const res = await fetch(path, { credentials: "same-origin" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await (await caches.open(PAGES)).put(path, res);
  // and the app files that page needs
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || [])];
  const cache = await caches.open(CACHE);
  await Promise.all(files.map((f) => cache.match(f).then((hit) => hit || fetch(f).then((r) => r.ok && cache.put(f, r)).catch(() => {}))));
}

self.addEventListener("message", (e) => {
  if (e.data?.type === "keep" && Array.isArray(e.data.urls)) {
    e.waitUntil(Promise.all(e.data.urls.slice(0, 10).map((u) => keepPage(new URL(u, location.origin).pathname).catch(() => {}))));
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && KEEPABLE.test(url.pathname)) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname, { cacheName: PAGES })) || caches.match(OFFLINE)),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
