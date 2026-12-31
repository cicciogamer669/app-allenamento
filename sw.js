// Service worker: l'app si apre subito dalla copia salvata sul telefono, anche senza rete o con rete lenta.
// Ogni versione ha la sua copia completa, scaricata tutta insieme: i file di versioni diverse non si mischiano.
// La versione nuova si scarica in background e si usa dall'apertura successiva.
// Le chiamate al Google Foglio non passano mai dalla cache.
const VERSIONE = 'v202612311526';
const CACHE = 'allenamento-' + VERSIONE;
const FILE = ['./', './index.html', './css/app.css', './js/app.js', './js/logica.js', './js/sync.js',
  './manifest.json', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  // 'reload': dal sito, non dalla cache del browser (che potrebbe avere ancora i file vecchi)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })))));
});
// la pagina lo manda quando ha già caricato tutti i suoi file: da lì in poi si può cambiare versione
self.addEventListener('message', e => { if (e.data === 'attiva') self.skipWaiting(); });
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
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(chiave, { ignoreSearch: true }))
    .catch(() => null)
    .then(r => r || fetch(e.request))
    .catch(() => new Response('Offline', { status: 503 })));
});
