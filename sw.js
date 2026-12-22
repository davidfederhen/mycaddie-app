// Offline support: try the network first (so a new build shows up straight away), fall back to a saved copy when
// there's no signal (golf courses...). Version changes with every build.
// Safety: a new version only takes over once ALL its core files are saved; if that fails (slow or half-finished
// deploy), the old version stays in charge with its files. A slow network never gives a blank screen: after 4 s we
// use a saved copy if there is one, otherwise we keep waiting for the network.
const CACHE = 'mycaddie-63170214ecc3';
const CORE = ['./', 'index.html', 'react.min.js', 'react-dom.min.js', 'screens.js', 'dcapp.js', 'manifest.webmanifest', 'icon-192.png', 'wordmark.png', 'apple-touch-icon.png'].concat(["assets/f7f69497ea13ceb1bba57c3db57650f0.webp"]); // __IMAGES__ = canvas pictures (club logos), filled in by build.py
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: 'reload' }).then((r) => {
    if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r);
  })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'keddie-map').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !font) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await caches.match('index.html') : null);
    // no-cache: always ask the server (GitHub Pages lets browsers reuse files for 10 minutes otherwise)
    const net = (same ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req)).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    let timer;
    const slow = new Promise((r) => { timer = setTimeout(r, 4000, 'slow'); });
    try {
      const first = await Promise.race([net, slow]);
      if (first !== 'slow') { clearTimeout(timer); if (first.ok || first.type === 'opaque') return first; return (await saved()) || first; }
      const hit = await saved(); if (hit) return hit;
      return await net;
    } catch (err) {
      clearTimeout(timer);
      const hit = await saved(); if (hit) return hit; throw err;
    }
  })());
});
