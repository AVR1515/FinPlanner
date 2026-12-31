// Service worker: caché del shell de la app y, para consulta sin conexión, de las lecturas (GET) de la API: primero red, y si no hay red, la última copia guardada.
const V = 'fp-v33'; const API = 'fp-api-v1';
const NO_CACHE = /^\/api\/(auth\/(?!me$)|backup|ai\/|connections|sync|shared|share|alerts\/prefs|.*\/files|.*\/export|passkey)/;
const SHELL = ['/', '/assets/css/app.css', '/assets/js/theme.js', '/assets/js/main.js', '/assets/js/core.js', '/assets/js/charts.js', '/assets/js/fx.js', '/assets/js/palette.js', '/assets/js/tour.js', '/assets/js/auth-reset.js', '/assets/js/offline.js', '/assets/js/xlsx.js', '/assets/js/views/calendar.js', '/assets/js/xl-ui.js', '/assets/js/rule-prompt.js', '/assets/js/alerts-ui.js', '/assets/img/icons.svg', '/assets/fonts/inter-latin-wght-normal.woff2', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V && x !== API).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/s/')) return;
  if (u.pathname.startsWith('/api/')) {
    if (NO_CACHE.test(u.pathname)) return;
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(API).then((ca) => ca.put(e.request, c)); } return r; }).catch(async () => {
      const m = await caches.open(API).then((ca) => ca.match(e.request)); if (!m) return new Response(JSON.stringify({ error: 'Sin conexión y sin copia guardada de estos datos' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      const h = new Headers(m.headers); h.set('X-FP-Offline', '1'); return new Response(m.body, { status: 200, headers: h });
    }));
    return;
  }
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('/'))));
});

// Al cerrar sesión se borran las copias de datos guardadas en este dispositivo.
self.addEventListener('message', (e) => { if (e.data === 'clear-api') e.waitUntil(caches.delete(API)); });
