// Service worker: rende il sito installabile (PWA) e tiene una copia dei file per quando la rete manca.
// Strategia "prima la rete" (come nel D&D Tracker): ogni file del sito va in rete con rivalidazione, la copia
// salvata serve solo se la rete non risponde. SDK di Firebase (versione nell'indirizzo) e caratteri di Google
// Fonts: prima la copia salvata. Database e accesso Google non passano di qui.
const CACHE = 'run-tracker-v20';   // alzare a ogni pubblicazione, insieme ad APP_VERSION in app.js
const STATIC_HOSTS = new Set(['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com']);

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (STATIC_HOSTS.has(url.hostname)) event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // con poco campo la rete può restare appesa: dopo 4 s si usa la copia (che intanto si aggiorna)
      const net = fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      });
      const slow = new Promise((resolve) => setTimeout(resolve, 4000)).then(() => cache.match(req, { ignoreSearch: true }));
      const res = await Promise.race([net, slow.then(hit => hit || net)]);
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const home = await cache.match('./') || await cache.match('index.html');
        if (home) return home;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
