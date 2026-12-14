// Service worker: l'app si apre anche senza rete.
// File dell'app: dalla cache subito, aggiornati in background (alla prossima apertura sono nuovi).
// Le chiamate al Google Foglio non passano mai dalla cache.
const VERSIONE = 'v202612141506';
const CACHE = 'allenamento-' + VERSIONE;
const FILE = ['./', './index.html', './css/app.css', './js/app.js', './js/logica.js', './js/sync.js',
  './manifest.json', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('allenamento-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // API Google: sempre in rete
  if (url.pathname.endsWith('/demo.json')) return;
  const chiave = e.request.mode === 'navigate' ? './index.html' : e.request;
  e.respondWith(caches.open(CACHE).then(async c => {
    const inCache = await c.match(chiave, { ignoreSearch: true });
    const rete = fetch(e.request).then(r => { if (r.ok) c.put(chiave, r.clone()); return r; }).catch(() => null);
    if (inCache) { e.waitUntil(rete); return inCache; }
    return (await rete) || new Response('Offline', { status: 503 });
  }));
});
