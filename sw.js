// Service Worker : appli utilisable hors ligne après le premier chargement.
// - Coquille (HTML/CSS/JS) et icônes : cache d'abord.
// - Données (data/*.json) : réseau d'abord, cache en secours → une mise à jour des JSON
//   est visible sans reconstruire l'appli ; hors ligne, la dernière version reste disponible.
const VERSION = "tqc-v19";
const SHELL = [
  "./", "index.html", "css/app.css", "js/app.js", "js/engine.js", "js/ui.js", "js/store.js", "js/play.js", "js/guide.js", "js/fiche.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
];
const DATA = ["data/manifest.json", "data/meta.json", "data/champions.json", "data/traits.json", "data/items.json", "data/augments.json", "data/comps.json"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: "reload" : ne jamais reprendre une copie périmée du cache HTTP du navigateur
    await cache.addAll([...SHELL, ...DATA].map((u) => new Request(u, { cache: "reload" })));
    // Toutes les icônes référencées par les données, pour le hors-ligne complet
    const icons = new Set();
    for (const f of DATA) {
      try {
        const json = await (await cache.match(f)).json();
        JSON.stringify(json, (k, v) => { if (k === "icon" && typeof v === "string") icons.add(v); return v; });
      } catch { /* fichier sans icônes */ }
    }
    await Promise.allSettled([...icons].map((u) => cache.add(u)));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname;
  if (path.includes("/data/") && path.endsWith(".json")) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const key = new Request(url.origin + url.pathname);
      // Réponse en erreur ou réseau coupé : version en cache, marquée pour que l'appli l'affiche.
      // L'appli valide ensuite l'ensemble des fichiers et garde le dernier jeu cohérent.
      const fromCache = async () => {
        const hit = await cache.match(key);
        if (!hit) return null;
        const headers = new Headers(hit.headers);
        headers.set("X-TQC-Cache", "1");
        return new Response(await hit.blob(), { status: 200, headers });
      };
      try {
        const res = await fetch(event.request, { cache: "no-store" });
        if (res.ok) { cache.put(key, res.clone()); return res; }
        return (await fromCache()) || res;
      } catch {
        return (await fromCache()) || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(event.request);
      if (res.ok && (path.includes("/assets/") || path.includes("/icons/"))) (await caches.open(VERSION)).put(event.request, res.clone());
      return res;
    } catch {
      if (event.request.mode === "navigate") return caches.match("index.html");
      return new Response("", { status: 504 });
    }
  })());
});
