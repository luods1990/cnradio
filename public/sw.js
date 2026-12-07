// Offline shell: network-first so UI updates take effect immediately, falling back to cache when offline.
const V = 'cnradio-v11';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/player.js', 'js/mpeg-stream.js', 'js/hls.light.min.js', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
