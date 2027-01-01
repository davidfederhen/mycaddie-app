// keddie.app: the home page, the privacy policy and the short address of invite links. app.keddie.app: the web app. The files come from public/ (build.mjs).
// https://keddie.app/@name opens the iPhone app if it is installed (iOS reads FILE to know that), otherwise the web app.
// APP = where invite links lead without the iPhone app. It moves to https://app.keddie.app/ once players have moved there; links already sent keep working.
const APP = 'https://davidfederhen.github.io/mycaddie-app/';
const FILE = { applinks: { details: [{ appIDs: ['LB6XG8GGY3.app.keddie'], components: [{ '/': '/@*', comment: 'invite links' }] }] } };
const PAGES = { '/': '/site/index.html', '/privacy': '/site/privacy.html' };
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': "frame-ancestors 'none'" };
const CARD = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src https://elldqzwzjctpetytonwq.supabase.co; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// a file from public/. "no-cache" = the browser may keep it but asks each time whether it changed, so an update shows at once
async function file(request, env, path, status) {
  const r = await env.ASSETS.fetch(new Request(new URL(path, request.url), { method: request.method, headers: request.headers }));
  const h = new Headers(r.headers); Object.keys(SAFE).forEach((k) => h.set(k, SAFE[k])); h.set('cache-control', 'no-cache');
  return new Response(r.body, { status: status && r.status === 200 ? status : r.status, headers: h });
}
export default {
  async fetch(request, env) {
    const { hostname, pathname, searchParams } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    if (hostname === 'app.keddie.app') return file(request, env, '/app' + (pathname === '/' ? '/index.html' : pathname));
    // Apple wants this one without any redirect
    if (pathname === '/.well-known/apple-app-site-association') return new Response(JSON.stringify(FILE), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
    if (pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n');   // open, so that messengers can load the preview of a link; the pages themselves say noindex
    if (pathname.startsWith('/.well-known/')) return new Response('Not found', { status: 404 });
    const name = /^\/(?:@|%40)([a-z0-9][a-z0-9_.]{1,28}[a-z0-9])\/?$/i.exec(pathname);
    const code = /^[0-9a-f]{12}$/.test(searchParams.get('p') || '') ? '&p=' + searchParams.get('p') : '';   // who it is, even after a change of the username (cloud/010)
    if (name) return new Response(null, { status: 302, headers: { location: APP + '?add=' + name[1].toLowerCase() + code, 'cache-control': 'no-store' } });
    // a scorecard for its player (site/card.js). The address is the key to the card, so it goes to nobody else, and nothing keeps the page
    if (/^\/c\/[A-Za-z0-9]{20,64}\/?$/.test(pathname)) { const r = await file(request, env, '/site/card.html'), h = new Headers(r.headers); h.set('referrer-policy', 'no-referrer'); h.set('cache-control', 'no-store'); h.set('content-security-policy', CARD); return new Response(r.body, { status: r.status, headers: h }); }
    if (PAGES[pathname]) return file(request, env, PAGES[pathname]);
    if (/^\/[\w-]+\.(css|js|png|webp|woff2|txt)$/.test(pathname)) return file(request, env, '/site' + pathname);
    return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
  }
};
