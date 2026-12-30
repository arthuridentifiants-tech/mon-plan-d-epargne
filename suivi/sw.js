// Réseau d'abord (pour recevoir les mises à jour), copie locale si hors connexion.
const CACHE = "suivi-10";
const FILES = ["./", "style.css", "app.js", "manifest.webmanifest", "icon-192.png", "../fonts/bricolage-grotesque-latin-700-normal.woff2", "../fonts/bricolage-grotesque-latin-800-normal.woff2", "../fonts/figtree-latin-400-normal.woff2", "../fonts/figtree-latin-600-normal.woff2", "../fonts/figtree-latin-700-normal.woff2"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; })
    .catch(async () => (await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true })) || Response.error()));
});
