// node build.mjs && node test/worker.test.mjs   (the files are played from public/)
import { existsSync, readFileSync } from 'node:fs';
import w from '../src/worker.js';
const APP = 'https://davidfederhen.github.io/mycaddie-app/', PUB = new URL('../public', import.meta.url).pathname; let bad = 0;
const env = { ASSETS: { fetch: async (r) => { const f = PUB + new URL(r.url).pathname; return existsSync(f) && !f.endsWith('/') ? new Response(readFileSync(f)) : new Response('', { status: 404 }); } } };
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok   ' : 'FAIL ', n, c ? '' : x); }, get = (p, host = 'keddie.app', o) => w.fetch(new Request('https://' + host + p, o), env), app = (p) => get(p, 'app.keddie.app');
for (const [p, to] of [['/@alexm', APP + '?add=alexm'], ['/@Alex.M_1/', APP + '?add=alex.m_1'], ['/%40alexm', APP + '?add=alexm'], ['/@alexm?next=//evil.com', APP + '?add=alexm'], ['/@alexm?p=0123456789ab', APP + '?add=alexm&p=0123456789ab'], ['/@alexm?p=x%26add=evil', APP + '?add=alexm'], ['/@', '/'], ['/@a', '/'], ['/@a//evil.com', '/'], ['/@x%22%3E', '/'], ['//evil.com', '/'], ['/whatever', '/']]) { const r = await get(p); ok(p, r.status === 302 && r.headers.get('location') === to, r.headers.get('location')); }
let r = await get('/.well-known/apple-app-site-association'), j = await r.json(); ok('the file for iOS, no redirect', r.status === 200 && r.headers.get('content-type') === 'application/json' && j.applinks.details[0].appIDs[0] === 'LB6XG8GGY3.app.keddie' && j.applinks.details[0].components[0]['/'] === '/@*');
ok('nothing else under .well-known', (await get('/.well-known/x')).status === 404);
r = await get('/'); const home = await r.text(); ok('home page', r.status === 200 && /Every round, remembered/.test(home) && !home.includes('['));
for (const f of [...home.matchAll(/(?:src|href)="(\/[\w.-]+)"/g)].map((m) => m[1])) ok('home page loads ' + f, (await get(f)).status === 200);
ok('nothing comes from anywhere else', ![...home.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].some((m) => !m[1].startsWith('https://app.keddie.app/')));
const draft = readFileSync(new URL('../site/privacy.html', import.meta.url), 'utf8').includes('['); r = await get('/privacy');
ok(draft ? 'unfinished policy: not on the site, no link to it' : 'policy is there and linked', draft ? r.status === 404 && !/privacy/.test(home) : r.status === 200 && /href="\/privacy"/.test(home), r.status);
r = await get('/c/AbCdEfGhJkLmNpQrStUvWx'); ok('scorecard link: the page, kept nowhere, told to nobody', r.status === 200 && r.headers.get('referrer-policy') === 'no-referrer' && r.headers.get('cache-control') === 'no-store' && /connect-src https:\/\/elld/.test(r.headers.get('content-security-policy')) && /card\.js/.test(await r.text()));
ok('not a link: home page', (await get('/c/short')).status === 302 && (await get('/c/')).status === 302); ok('its script', (await get('/card.js')).status === 200); ok('the picture for messengers', /og:image" content="https:\/\/keddie\.app\/card-preview\.png"/.test(await (await get('/c/AbCdEfGhJkLmNpQrStUvWx')).text()) && (await get('/card-preview.png')).status === 200);
r = await app('/'); ok('web app at its own address', r.status === 200 && /screens\.js/.test(await r.text()) && r.headers.get('cache-control') === 'no-cache');
for (const f of ['index.html', 'screens.js', 'sw.js', 'manifest.webmanifest', 'account.js']) ok('web app: ' + f, (await app('/' + f)).status === 200);
ok('web app: no source code, no repo files', (await app('/_build/build.py')).status === 404 && (await app('/README.md')).status === 404 && (await app('/.gitignore')).status === 404 && (await app('/../site/index.html')).status === 404);
ok('keddie.app doesn\'t serve app files', (await get('/screens.js')).status === 404); ok('reading only', (await get('/', 'keddie.app', { method: 'POST' })).status === 405);
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
