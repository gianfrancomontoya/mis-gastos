// Service worker: guarda los archivos de la app para que funcione sin internet.
// No toca tus datos (esos están en IndexedDB, cifrados) y no se conecta a ningún otro sitio.
const VERSION = 'mis-gastos-v2.10.0';
const FILES = ['./', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/util.js', './js/db.js', './js/crypto.js', './js/model.js', './js/feriados.js', './js/io.js', './js/charts.js', './js/demo.js', './js/glyphs.js', './js/cloud.js', './fonts/plus-jakarta-sans.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mis-gastos-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const idx = await cache.match('./index.html'); if (idx) return idx; }
    return fetch(req);
  }));
});
