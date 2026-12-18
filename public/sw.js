/* Easecan offline. On the first visit every file the app needs is saved (the list and VERSION are written by
   scripts/precache.mjs after each build), so from then on the app opens and grades with no connection at all.
   Pages: the network when it answers within a moment, else the saved copy. Code, styles and fonts: the saved copy. */
const VERSION = 'easecan-dev';
const PRECACHE = [];
const CORE = ['/', '/grade/', '/grade/exam/', '/grade/link/', '/grade/records/', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'];
const WAIT = 2500; // ms a page may take from the network before the saved copy is used

self.addEventListener('install', e => {
  // each file on its own, so one that fails does not stop the rest from being saved
  e.waitUntil(caches.open(VERSION).then(c => Promise.allSettled([...new Set([...CORE, ...PRECACHE])].map(u => c.add(new Request(u, { cache: 'reload' })))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/** the network, but no longer than `ms`; the response still goes into the cache when it comes */
function fresh(req, key, ms) {
  const net = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(key, copy)); } return r; });
  const late = new Promise(res => setTimeout(() => res(null), ms));
  return { net, first: Promise.race([net.catch(() => null), late]) };
}

self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // other sites (the phone link's relay) are never cached
  if (req.mode === 'navigate' || /\.txt$/.test(url.pathname)) {
    // a page, or the data a page loads when you move between pages; an exam's address carries ?id=…, and any exam
    // opens from the one saved page
    const page = req.mode === 'navigate';
    const key = page ? url.pathname.replace(/([^/])$/, '$1/') : url.pathname;
    e.respondWith((async () => {
      const { net, first } = fresh(req, key, WAIT);
      const r = await first; if (r && r.ok) return r;
      const saved = await caches.match(key, { ignoreSearch: true });
      if (saved) return saved;
      try { return await net; } catch { return (page && (await caches.match('/grade/'))) || Response.error(); }
    })());
    return;
  }
  // A saved file is found by its path alone. For a worker, or any request with a query, the saved body goes back in a
  // new response: a worker takes its own address from the response, and the scanner's worker reads its start-up
  // settings from that address (?params=… or #params=…). The saved response itself has none, and the worker dies.
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => (hit && (url.search || req.destination.endsWith('worker') ? new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers }) : hit)) || fetch(req).then(r => {
    if (r.ok && (/^\/(_next\/static|icons)\//.test(url.pathname) || /\.(js|css|woff2?|png|svg|wasm|mjs)$/.test(url.pathname))) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  })));
});
