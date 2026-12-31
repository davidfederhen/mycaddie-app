import w from '../src/worker.js';
const APP = 'https://davidfederhen.github.io/mycaddie-app/'; let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok   ' : 'FAIL ', n, c ? '' : x); }, get = (p) => w.fetch(new Request('https://keddie.app' + p));
for (const [p, to] of [['/@alexm', '?add=alexm'], ['/@Alex.M_1/', '?add=alex.m_1'], ['/%40alexm', '?add=alexm'], ['/', ''], ['/@', ''], ['/@a', ''], ['/@a//evil.com', ''], ['/@x%22%3E', ''], ['//evil.com', ''], ['/@alexm?next=//evil.com', '?add=alexm']]) { const r = get(p); ok(p, r.status === 302 && r.headers.get('location') === APP + to, r.headers.get('location')); }
const r = get('/.well-known/apple-app-site-association'), j = await r.json(); ok('the file for iOS, no redirect', r.status === 200 && r.headers.get('content-type') === 'application/json' && j.applinks.details[0].appIDs[0] === 'LB6XG8GGY3.app.keddie' && j.applinks.details[0].components[0]['/'] === '/@*');
ok('nothing else under .well-known', get('/.well-known/x').status === 404); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
