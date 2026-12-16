// Network-first, with CNRadio's own offline fallback on the shared Pages origin.
const CACHE_PREFIX = 'cnradio-';
const V = CACHE_PREFIX + 'v19';
const SHELL = ['./', 'index.html', 'data/index.json', 'css/app.css', 'js/app.js', 'js/library.js', 'js/navigation.js', 'js/player.js', 'js/yunting.js', 'js/mpeg-stream.js', 'js/hls.light.min.js', 'icons/sky.svg', 'icons/ribbon.svg', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== V)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(V);
    try {
      const response = await fetch(e.request);
      if (response.ok) await cache.put(e.request, response.clone()).catch(() => {});
      return response;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
