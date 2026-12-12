// Service worker di Marco's Films
// Strategia:
//  - index.html e file dell'app: PRIMA la rete (così ricevi sempre l'ultima versione pubblicata,
//    senza numeri di versione da aggiornare); se sei offline o la rete è troppo lenta, uso la copia salvata.
//  - Librerie esterne (sql.js, font): PRIMA la copia salvata, perché gli indirizzi sono versionati e non cambiano.
//  - Dropbox e tutto il resto: non toccato, passa sempre in rete.
// Il nome della cache va cambiato SOLO se aggiungi o togli file dall'elenco SHELL / LIBS qui sotto.

const CACHE = 'marcos-films-v1';
const NETWORK_TIMEOUT_MS = 4000;

// File dell'app (stessa cartella di sw.js)
const SHELL = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];

// Librerie esterne indispensabili per aprire l'app offline
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.2/sql-wasm.js',
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.2/sql-wasm.wasm'
];

// Host esterni serviti "prima la copia salvata"
const CACHE_FIRST_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

const INDEX_URL = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Se un file non si scarica, gli altri vengono salvati comunque
    await Promise.allSettled([
      ...SHELL.map(f => cache.add(new URL(f, self.registration.scope).href)),
      ...LIBS.map(u => cache.add(u))
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS))
    ]);
    if (res && res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(key);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  // Le risposte "opache" (script caricati da altri siti) sono comunque salvabili
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Stesso sito: l'app
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      // Ignoro ?code=... del login Dropbox: la pagina è sempre index.html
      event.respondWith(networkFirst(request, INDEX_URL));
    } else {
      event.respondWith(networkFirst(request, request));
    }
    return;
  }

  // Librerie e font esterni
  if (CACHE_FIRST_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request));
  }
  // Tutto il resto (Dropbox, ecc.) non viene intercettato
});
