// Offline support: always try the network first (so a new build shows up straight away), fall back to the saved
// copy when there's no signal (golf courses...). Version changes with every build.
const CACHE = 'mycaddie-d0b9cdd63de0';
const CORE = ['./', 'index.html', 'react.min.js', 'react-dom.min.js', 'screens.js', 'dcapp.js', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {})); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !font) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
      // no-cache: always ask the server (GitHub Pages lets browsers reuse files for 10 minutes otherwise)
      const res = await (same ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', signal: ctl.signal }) : fetch(req, { signal: ctl.signal })); clearTimeout(t);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
      if (hit) return hit; throw err;
    }
  })());
});
