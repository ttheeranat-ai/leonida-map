// Service worker: keeps the app and map tiles available offline.
// Bump SHELL_VERSION whenever you change app files so phones pick up the update.
const SHELL_VERSION = "shell-v2";
const TILE_CACHE = "tiles-v1";
const SHELL = [
  "./",
  "index.html",
  "css/style.css",
  "js/categories.js",
  "js/app.js",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "data/places.json",
  "data/locations.json",
  "data/categories.json",
  "tiles/manifest.json",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(SHELL_VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("shell-") && k !== SHELL_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Map tiles: cache first, save on first view.
  if (url.pathname.includes("/tiles/") && url.pathname.endsWith(".jpg")) {
    e.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const hit = await cache.match(req.url);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req.url, res.clone());
          return res;
        } catch (err) {
          return new Response("", { status: 504 });
        }
      })
    );
    return;
  }

  // App files: serve from cache instantly, refresh in the background.
  e.respondWith(
    caches.open(SHELL_VERSION).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      const res = await net;
      return res || (req.mode === "navigate" ? cache.match("index.html") : new Response("", { status: 504 }));
    })
  );
});
