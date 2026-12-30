// Service worker: cache the app shell; API calls always go to the network.
const V = 'fp-v14';
const SHELL = ['/', '/assets/css/app.css', '/assets/js/theme.js', '/assets/js/main.js', '/assets/js/core.js', '/assets/js/charts.js', '/assets/js/fx.js', '/assets/js/palette.js', '/assets/js/alerts-ui.js', '/assets/img/icons.svg', '/assets/fonts/inter-latin-wght-normal.woff2', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('/'))));
});
