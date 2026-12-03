// Trippie service worker: keeps the app itself available offline. Live data is never cached here
// (the relay is on another origin; requests to it pass straight through).
const VERSION = '1796269333592';
const CACHE = 'trippie-' + VERSION;
const SHELL = ['./', './index.html', './styles.css', './manifest.webmanifest',
  './js/app.js', './js/core.js', './js/api.js', './js/ui.js', './js/store.js', './js/format.js',
  './js/alerts.js', './js/fares.js', './js/geo.js', './js/network.js', './js/voice.js', './js/voice-ui.js', './js/map.js', './js/components.js', './js/modes.js', './js/eta.js', './js/opal.js', './js/journeys.js', './js/tracking.js', './js/connections.js', './js/tripcache.js', './js/folders.js', './js/tripsort.js', './js/dragsort.js', './data/network.json',
  './js/screens/home.js', './js/screens/edit.js', './js/screens/trip.js', './js/screens/track.js',
  './js/screens/fare.js', './js/screens/settings.js',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css',
  './icons/logo.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the HTTP cache so a new version never precaches old files
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('trippie-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;              // relay, map tiles: straight to the network

  // App files: network first (always fresh when online, GitHub Pages caches for 10 min otherwise),
  // falling back to the cached copy offline.
  e.respondWith(
    fetch(req, { cache: 'no-store' })
      .then((res) => {
        if (res.ok && !url.pathname.endsWith('/version.json')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? './index.html' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: true })
        .then((hit) => hit || new Response('', { status: 504 })))
  );
});
