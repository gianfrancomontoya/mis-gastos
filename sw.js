// Service worker: guarda los archivos de la app para que funcione sin internet.
// No toca tus datos (esos están en IndexedDB, cifrados) y no se conecta a ningún otro sitio.
const VERSION = 'mis-gastos-v2.18.0';
const FILES = ['./', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/util.js', './js/db.js', './js/crypto.js', './js/model.js', './js/feriados.js', './js/claude.js', './js/registro.js', './js/consultar.js', './js/imagenes.js', './js/conversar.js', './js/cuadrar.js', './js/io.js', './js/charts.js', './js/demo.js', './js/glyphs.js', './js/cloud.js', './fonts/plus-jakarta-sans.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  // Íconos neutros (tools/iconos.py)
  './marea.html', './marea.webmanifest', './icons/marea-180.png', './icons/marea-192.png', './icons/marea-512.png',
  './cumbre.html', './cumbre.webmanifest', './icons/cumbre-180.png', './icons/cumbre-192.png', './icons/cumbre-512.png',
  './maceta.html', './maceta.webmanifest', './icons/maceta-180.png', './icons/maceta-192.png', './icons/maceta-512.png',
  './cometa.html', './cometa.webmanifest', './icons/cometa-180.png', './icons/cometa-192.png', './icons/cometa-512.png',
  './faro.html', './faro.webmanifest', './icons/faro-180.png', './icons/faro-192.png', './icons/faro-512.png'];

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
