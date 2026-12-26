// Tests the worker against a fake Anthropic API on localhost (no key, no cost). Run: node test/worker.test.mjs
import http from 'node:http';
import worker from '../src/worker.js';

let next = null, seen = null;
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    seen = { url: req.url, headers: req.headers, body: JSON.parse(b || '{}') };
    const [status, body] = next; res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body));
  });
});
await new Promise((r) => srv.listen(0, r));
const env = { ANTHROPIC_API_KEY: 'sk-test', APP_PASSPHRASE: 'pass word 1', ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + srv.address().port };
const O = 'https://davidfederhen.github.io';
const card = { course: 'Golfclub Pankow', date: '2026-06-05', holes: Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, score: 5, putts: 2 })), notes: null, unsure: [7], pickups: [12] };
const ok = (text, extra = {}) => [200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 3000, output_tokens: 2000 }, ...extra }];
const post = (body, { origin = O, key = 'pass word 1' } = {}) => worker.fetch(new Request('https://w.example/', { method: 'POST', headers: { Origin: origin, 'X-Keddie-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env);
const good = { prompt: 'read it', image: { media_type: 'image/jpeg', data: 'AAAA' } };
let fails = 0;
const check = async (name, resP, status, test) => { const r = await resP; const j = r.status === 204 ? null : await r.json(); const pass = r.status === status && (!test || test(j, r)); if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name, pass ? '' : JSON.stringify({ status: r.status, j })); };

next = ok(JSON.stringify(card));
await check('reads a card', post(good), 200, (j, r) => j.holes.length === 18 && j.unsure[0] === 7 && j.pickups[0] === 12 && j.course === 'Golfclub Pankow' && r.headers.get('access-control-allow-origin') === O);
await check('sends model, fallbacks, schema, image first', Promise.resolve(new Response(JSON.stringify(seen.body))), 200, (b) => b.model === 'claude-opus-5-5' && b.fallbacks === 'default' && b.output_config.format.type === 'json_schema' && b.messages[0].content[0].type === 'image' && b.output_config.format.schema.required.includes('unsure') && b.output_config.format.schema.required.includes('pickups') && b.messages[0].content[1].text.includes('"pickups"') && b.messages[0].content[1].text.includes('"unsure"') && seen.headers['anthropic-beta'].includes('server-side-fallback-2026-07-01'));
await check('wrong passphrase', post(good, { key: 'nope' }), 401, (j) => j.error === 'not_granted');
await check('no passphrase', post(good, { key: '' }), 401, (j) => j.error === 'not_granted');
await check('other website', post(good, { origin: 'https://evil.example' }), 403, (j) => j.error === 'origin');
await check('preflight ok', worker.fetch(new Request('https://w.example/', { method: 'OPTIONS', headers: { Origin: O } }), env), 204);
await check('health check', worker.fetch(new Request('https://w.example/'), env), 200, (j) => j.configured === true);
await check('bad image type', post({ prompt: 'x', image: { media_type: 'image/heic', data: 'AAAA' } }), 400, (j) => j.error === 'image_rejected');
await check('huge image', post({ prompt: 'x', image: { media_type: 'image/jpeg', data: 'A'.repeat(7.2e6) } }), 413, (j) => j.error === 'image_rejected');
await check('huge prompt', post({ prompt: 'x'.repeat(9000), image: good.image }), 400);
next = ok('```json\n' + JSON.stringify(card) + '\n```');
await check('fenced JSON still parses', post(good), 200, (j) => j.holes.length === 18);
next = ok('not json');
await check('garbage answer', post(good), 200, (j) => j.error === 'invalid_json');
next = ok('', { content: [], stop_reason: 'refusal' });
await check('refusal', post(good), 200, (j) => j.error === 'refused');
next = [429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }];
await check('rate limited', post(good), 429, (j) => j.error === 'rate_limited');
next = [400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }];
await check('out of credit', post(good), 402, (j) => j.error === 'spend_limit');
next = [401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }];
await check('bad API key', post(good), 502, (j) => j.error === 'key_problem');
await check('not configured', worker.fetch(new Request('https://w.example/', { method: 'POST', headers: { Origin: O } }), {}), 503, (j) => j.error === 'not_configured');

// GET /map: private hole-map data behind the passphrase
const getMap = (e, { origin = O, key = 'pass word 1', path = '/map' } = {}) => worker.fetch(new Request('https://w.example' + path, { headers: { Origin: origin, 'X-Keddie-Key': key } }), e);
const MAPV = JSON.stringify({ v: 'abc', blocks: { hole8: 'const X = 1;' } });
const kvEnv = { ...env, MAPS: { get: async (k) => (k === 'map' ? MAPV : null) } };
await check('map from KV', getMap(kvEnv), 200, (j, r) => j.v === 'abc' && j.blocks.hole8 && r.headers.get('access-control-allow-origin') === O);
await check('map trailing slash', getMap(kvEnv, { path: '/map/' }), 200, (j) => j.v === 'abc');
await check('map from MAP_JSON', getMap({ ...env, MAP_JSON: MAPV }), 200, (j) => j.v === 'abc');
await check('map wrong passphrase', getMap(kvEnv, { key: 'nope' }), 401, (j) => j.error === 'not_granted');
await check('map other website', getMap(kvEnv, { origin: 'https://evil.example' }), 403, (j) => j.error === 'origin');
await check('map not uploaded', getMap(env), 404, (j) => j.error === 'no_map');
await check('preflight allows GET', worker.fetch(new Request('https://w.example/map', { method: 'OPTIONS', headers: { Origin: O } }), env), 204, (j, r) => /GET/.test(r.headers.get('access-control-allow-methods')));

// GET /holes: private hole maps per course, 204 when the phone already has this version
const HOLES = JSON.stringify({ v: 'h1', files: { 'th-x/main': { courseId: 'th-x/main', holes: [{}] } } });
const hEnv = { ...env, MAPS: { get: async (k) => (k === 'holes' ? HOLES : null) } };
await check('holes from KV', getMap(hEnv, { path: '/holes' }), 200, (j, r) => j.v === 'h1' && !!j.files['th-x/main'] && r.headers.get('access-control-allow-origin') === O);
await check('holes older version', getMap(hEnv, { path: '/holes?v=h0' }), 200, (j) => j.v === 'h1');
await check('holes same version', getMap(hEnv, { path: '/holes?v=h1' }), 204);
await check('holes wrong passphrase', getMap(hEnv, { path: '/holes?v=h1', key: 'nope' }), 401, (j) => j.error === 'not_granted');
await check('holes other website', getMap(hEnv, { path: '/holes', origin: 'https://evil.example' }), 403, (j) => j.error === 'origin');
await check('holes not uploaded', getMap(kvEnv, { path: '/holes' }), 404, (j) => j.error === 'no_holes');
await check('map without its key', getMap(hEnv), 404, (j) => j.error === 'no_map');
srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
