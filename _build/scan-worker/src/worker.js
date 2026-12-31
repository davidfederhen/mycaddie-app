// Keddie scorecard reader: a small Cloudflare Worker that keeps the Anthropic API key away from the phone app.
//
// The phone app POSTs { prompt, image: { media_type, data(base64) } } with header "X-Keddie-Key: <passphrase>".
// The worker asks Claude to read the scorecard photo and returns the JSON object Claude produced:
//   { course, date, holes: [{ hole, par, score, putts }], notes, unsure: [hole numbers read with low confidence], pickups: [hole numbers picked up] }
// Errors come back as { error: <code> } using the same codes the app's screens already understand
// (not_granted, rate_limited, image_rejected, invalid_json, refused, ...).
//
// Nothing is stored: the photo only passes through memory for this one request.
//
// Settings (Cloudflare dashboard > the worker > Settings > Variables and Secrets):
//   ANTHROPIC_API_KEY  secret  the API key (with a monthly spend limit set in the Claude Console)
//   APP_PASSPHRASE     secret  the passphrase typed once into the phone app
//   ALLOWED_ORIGINS    text    optional, comma-separated; default https://davidfederhen.github.io + capacitor://localhost
//   MODEL              text    optional; default claude-opus-5-5
//   MAPS               KV namespace binding with the private hole-map data: key "map" for GET /map (or MAP_JSON, secret, instead),
//                      key "holes" for GET /holes
//
// DISPOSABLE ON PURPOSE: this is a stop-gap until the app's backend/platform is chosen (roadmap: Next).
// The app talks to it through one adapter in dcapp.js, so replacing it means changing that adapter only.

import Anthropic from '@anthropic-ai/sdk';

// capacitor://localhost = the native iPhone app (native/, TestFlight).
// app.keddie.app = the web app's own address, github.io = its old one.
const DEFAULT_ORIGINS = 'https://davidfederhen.github.io,https://app.keddie.app,capacitor://localhost';
const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // the API's per-image limit
const MAX_PROMPT_CHARS = 8000;
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Added to every prompt, so the app's fix-and-confirm step knows which read scores to double-check and which holes were picked up.
const UNSURE = '\n\nAlso fill "unsure": the hole numbers whose score you did read but are not fully sure about (smudged, overwritten, ambiguous digit, unclear which row). Holes you could not read at all stay null in "holes" and are not listed here. Use [] when everything is clear.' +
  '\n\nAlso fill "pickups": the hole numbers where the player picked up (did not hole out): the score box shows a dash, a stroke through it, an X or "P", or is empty while the rest of the row is filled in. Keep score null for those holes in "holes" and do not list them in "unsure", even if an adjusted score is written next to the mark. Use [] when there are none.';

// The shape both app screens expect. Strict JSON output keeps the answer parseable.
const nullable = (type) => ({ anyOf: [{ type }, { type: 'null' }] });
const SCHEMA = {
  type: 'object',
  properties: {
    course: nullable('string'),
    date: nullable('string'),
    holes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { hole: { type: 'integer' }, par: nullable('integer'), score: nullable('integer'), putts: nullable('integer') },
        required: ['hole', 'par', 'score', 'putts'],
        additionalProperties: false
      }
    },
    notes: nullable('string'),
    unsure: { type: 'array', items: { type: 'integer' } },
    pickups: { type: 'array', items: { type: 'integer' } }
  },
  required: ['course', 'date', 'holes', 'notes', 'unsure', 'pickups'],
  additionalProperties: false
};

function cors(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Keddie-Key', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return { ok: !!h['Access-Control-Allow-Origin'], headers: h };
}

function reply(status, body, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

// Constant-time comparison, so the passphrase can't be guessed letter by letter from response times.
function same(a, b) {
  const x = new TextEncoder().encode(String(a || '')), y = new TextEncoder().encode(String(b || ''));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0 && x.length > 0;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const c = cors(origin, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: c.ok ? 204 : 403, headers: c.headers });
    // Private map data (2026-12-20): licensed hole-map blocks the public app build leaves out. Same passphrase and
    // origin rules as scanning. Stored in Workers KV (binding MAPS, key "map"), or in the MAP_JSON secret if small.
    if (request.method === 'GET' && new URL(request.url).pathname.replace(/\/+$/, '') === '/map') {
      if (!c.ok) return reply(403, { error: 'origin' }, c.headers);
      if (!env.APP_PASSPHRASE) return reply(503, { error: 'not_configured' }, c.headers);
      if (!same(request.headers.get('X-Keddie-Key'), env.APP_PASSPHRASE)) return reply(401, { error: 'not_granted' }, c.headers);
      const raw = (env.MAPS ? await env.MAPS.get('map') : null) || env.MAP_JSON || null;
      if (!raw) return reply(404, { error: 'no_map' }, c.headers);
      return new Response(raw, { status: 200, headers: { ...c.headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    // Private hole maps per course (2026-12-26), KV key "holes": { "v": "...", "files": { courseId: file } }, made by
    // pack-hole-maps.py, which puts "v" first. GET /holes?v=<version the phone has> answers 204 when nothing changed.
    if (request.method === 'GET' && new URL(request.url).pathname.replace(/\/+$/, '') === '/holes') {
      if (!c.ok) return reply(403, { error: 'origin' }, c.headers);
      if (!env.APP_PASSPHRASE) return reply(503, { error: 'not_configured' }, c.headers);
      if (!same(request.headers.get('X-Keddie-Key'), env.APP_PASSPHRASE)) return reply(401, { error: 'not_granted' }, c.headers);
      const raw = env.MAPS ? await env.MAPS.get('holes') : null;
      if (!raw) return reply(404, { error: 'no_holes' }, c.headers);
      const v = (/^\s*\{\s*"v"\s*:\s*"([^"]+)"/.exec(raw.slice(0, 200)) || [])[1], has = new URL(request.url).searchParams.get('v');
      if (v && has === v) return new Response(null, { status: 204, headers: { ...c.headers, 'Cache-Control': 'no-store' } });
      return new Response(raw, { status: 200, headers: { ...c.headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    if (request.method === 'GET') return reply(200, { ok: true, service: 'keddie-scan', configured: !!(env.ANTHROPIC_API_KEY && env.APP_PASSPHRASE) }, c.headers);
    if (request.method !== 'POST') return reply(405, { error: 'method' }, c.headers);
    if (!c.ok) return reply(403, { error: 'origin' }, c.headers);
    if (!env.ANTHROPIC_API_KEY || !env.APP_PASSPHRASE) return reply(503, { error: 'not_configured' }, c.headers);
    if (!same(request.headers.get('X-Keddie-Key'), env.APP_PASSPHRASE)) return reply(401, { error: 'not_granted' }, c.headers);

    let body;
    try { body = await request.json(); } catch (e) { return reply(400, { error: 'bad_request' }, c.headers); }
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const img = body.image || {};
    if (!prompt || prompt.length > MAX_PROMPT_CHARS) return reply(400, { error: 'bad_request' }, c.headers);
    if (!MEDIA_TYPES.includes(img.media_type) || typeof img.data !== 'string' || !img.data) return reply(400, { error: 'image_rejected' }, c.headers);
    if (img.data.length * 0.75 > MAX_IMAGE_BYTES) return reply(413, { error: 'image_rejected' }, c.headers);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}), maxRetries: 2, timeout: 90 * 1000 });
    let msg;
    try {
      msg = await client.beta.messages.create({
        model: env.MODEL || DEFAULT_MODEL,
        max_tokens: 16000,
        // If a safety check declines the request, the API retries it on a suitable model inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } },
            { type: 'text', text: prompt + UNSURE }
          ]
        }]
      });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return reply(429, { error: 'rate_limited' }, c.headers);
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return reply(502, { error: 'key_problem' }, c.headers);
      if (e instanceof Anthropic.BadRequestError) {
        const m = String((e && e.message) || '');
        // Running out of credit or hitting the monthly spend limit comes back as a 400 about billing/credit.
        if (/credit|billing|spend|limit/i.test(m)) return reply(402, { error: 'spend_limit' }, c.headers);
        if (/image/i.test(m)) return reply(400, { error: 'image_rejected' }, c.headers);
        return reply(400, { error: 'bad_request', detail: m.slice(0, 300) }, c.headers);
      }
      if (e instanceof Anthropic.APIConnectionError) return reply(502, { error: 'upstream_unreachable' }, c.headers);
      if (e instanceof Anthropic.APIError) return reply(502, { error: 'upstream', status: e.status || null }, c.headers);
      return reply(500, { error: 'internal' }, c.headers);
    }

    // Token counts only (never the photo or the scores), so the real cost per scan can be checked in the logs.
    console.log(JSON.stringify({ scan: true, model: msg.model, stop: msg.stop_reason, usage: msg.usage && { in: msg.usage.input_tokens, out: msg.usage.output_tokens } }));
    if (msg.stop_reason === 'refusal') return reply(200, { error: 'refused' }, c.headers);
    const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!text) return reply(200, { error: 'empty_completion' }, c.headers);
    try {
      const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      return reply(200, json, c.headers);
    } catch (e) {
      return reply(200, { error: 'invalid_json' }, c.headers);
    }
  }
};
