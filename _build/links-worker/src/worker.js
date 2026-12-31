// keddie.app: the short address of invite links. https://keddie.app/@name opens the iPhone app if it is installed (iOS reads FILE to know that), otherwise the web app.
// The web app may move later: change APP here, links already sent keep working.
const APP = 'https://davidfederhen.github.io/mycaddie-app/';
const FILE = { applinks: { details: [{ appIDs: ['LB6XG8GGY3.app.keddie'], components: [{ '/': '/@*', comment: 'invite links' }] }] } };
export default {
  fetch(request) {
    const { pathname } = new URL(request.url);
    // Apple wants this one without any redirect
    if (pathname === '/.well-known/apple-app-site-association') return new Response(JSON.stringify(FILE), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
    if (pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n');   // open, so that messengers can load the preview of a link; the web app itself says noindex
    if (pathname.startsWith('/.well-known/')) return new Response('Not found', { status: 404 });
    const name = /^\/(?:@|%40)([a-z0-9][a-z0-9_.]{1,28}[a-z0-9])\/?$/i.exec(pathname);
    return new Response(null, { status: 302, headers: { location: name ? APP + '?add=' + name[1].toLowerCase() : APP, 'cache-control': 'no-store' } });
  }
};
