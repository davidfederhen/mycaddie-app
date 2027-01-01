// Offline support: try the network first (so a new build shows up straight away), fall back to a saved copy when
// there's no signal (golf courses...). Version changes with every build.
// Safety: a new version only takes over once ALL its core files are saved; if that fails (slow or half-finished
// deploy), the old version stays in charge with its files. A slow network never gives a blank screen: after 4 s we
// use a saved copy if there is one, otherwise we keep waiting for the network.
const CACHE = 'mycaddie-7a1f8149a072';
const CORE = ['./', 'index.html', 'react.min.js', 'react-dom.min.js', 'screens.js', 'cloud.js', 'photos.js', 'tracks.js', 'away.js', 'account.js', 'friends.js', 'cards.js', 'partners.js', 'people.js', 'reactions.js', 'dcapp.js', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png', 'fonts.css', 'font-inter-latin.woff2', 'font-inter-latin-ext.woff2', 'font-archivo-latin.woff2'].concat(["assets/7538f15990ee20b8e5233c881e1776da.webp", "assets/d85f9fec01422f241a7cb4eb3b6c724a.webp"]); // __IMAGES__ = canvas pictures (club logos), filled in by build.py
// DATA = course list, places and hole maps (filled in by build.py): needed on the course without signal, also right after an update.
// They live in their own cache that survives new builds. A changed file always gets a new name, so a saved copy is never out of date.
const DATA = ["assets/5eee03a0ee67a598689ee620343c9ab9.json", "assets/8cf9650b2c52e112aaa6427f9cb4a14f.json", "assets/e072978d79beb8f8276d9c7f630273b9.json", "assets/e40f1eb4a9be1bc3006a2c439605a52f.json", "assets/f20ecc64feea42eee50df4eb509cd195.json"], DATA_CACHE = 'keddie-data';
const saveData = () => caches.open(DATA_CACHE).then((c) => Promise.all(DATA.map((u) => c.match(u).then((hit) => hit || fetch(u, { cache: 'reload' }).then((r) => {
  if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r);
})))));
const DATA_URLS = DATA.map((u) => new URL(u, self.registration.scope).href);
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: 'reload' }).then((r) => {
    if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r);
  })))).then(saveData).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'keddie-map' && k !== DATA_CACHE).map((k) => caches.delete(k))))
    .then(() => caches.open(DATA_CACHE)).then((c) => c.keys().then((rs) => Promise.all(rs.filter((r) => DATA_URLS.indexOf(r.url) < 0).map((r) => c.delete(r))))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin; if (!same) return;
  if (same && DATA_URLS.indexOf(url.origin + url.pathname) >= 0) {   // saved copy first, the network only if it is missing
    e.respondWith(caches.open(DATA_CACHE).then((c) => c.match(url.origin + url.pathname).then((hit) => hit || fetch(req.url).then((r) => {
      if (r.ok) c.put(url.origin + url.pathname, r.clone()).catch(() => {}); return r;
    }))));
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await caches.match('index.html') : null);
    // no-cache: always ask the server (GitHub Pages lets browsers reuse files for 10 minutes otherwise)
    const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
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
