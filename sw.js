// Service worker: l'app si apre anche senza rete.
// Con rete: file sempre freschi dal sito (così un aggiornamento si vede subito e i file non si mischiano
// tra versioni); se la rete non risponde entro 3 s o manca, si usa la copia salvata.
// Le chiamate al Google Foglio non passano mai dalla cache.
const VERSIONE = 'v202612301656';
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
    const rete = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(chiave, r.clone()); return r; });
    const scadenza = new Promise(ok => setTimeout(ok, 3000, null));
    const r = await Promise.race([rete.catch(() => null), scadenza]);
    if (r && r.ok) return r;
    const inCache = await c.match(chiave, { ignoreSearch: true });
    if (inCache) { e.waitUntil(rete.catch(() => {})); return inCache; }
    return (await rete.catch(() => null)) || new Response('Offline', { status: 503 });
  }));
});
