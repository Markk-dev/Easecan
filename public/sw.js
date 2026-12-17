/* Easecan offline cache. Pages: network first, cached copy when offline. Static files: cache first. */
const VERSION = 'easecan-v1';
const CORE = ['/', '/grade/', '/grade/exam/', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // other sites are never cached
  if (req.mode === 'navigate') {
    // the exam page's address carries ?id=…; offline, any exam opens from the one cached page
    const key = url.pathname.startsWith('/grade/exam') ? '/grade/exam/' : req;
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(key, copy)); return r; })
      .catch(() => caches.match(key).then(r => r || caches.match('/grade/'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok && (/^\/(_next\/static|icons)\//.test(url.pathname) || /\.(js|css|woff2?|png|svg|wasm)$/.test(url.pathname))) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  })));
});
