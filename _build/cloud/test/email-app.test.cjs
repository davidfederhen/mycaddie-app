// Signing in by email code in the built app, in a browser, against the real sign-in server (run-auth.sh). Rounds and photos are not part of it (app.test.cjs has them).
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), m = require('./fake-mail.cjs')(+process.env.MAIL, +process.env.SITE, process.env.MAILS);
const APP = process.env.APP, A = process.env.AUTH; let bad = 0; const ok = (n, x, d) => { if (!x) bad++; console.log((x ? '  ok   ' : '  FAIL ') + n + (x ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/json' };
  const srv = http.createServer((q, r) => { let f = path.join(APP, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': type[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0); const U = `http://localhost:${srv.address().port}/`;
  const br = await chromium.launch(), errs = [];
  async function phone() { const g = {}, x = await br.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true }), p = await x.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(8000);
    await x.route(/^https:\/\//, async (r) => { const q = r.request(), u = new URL(q.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (!/^elldqz/.test(u.host) || g.dead) return r.abort(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (!u.pathname.startsWith('/auth/v1/')) return r.fulfill({ status: 503, headers: cors, body: '{}' });
      const a = await fetch(A + u.pathname.slice(8) + u.search, { method: q.method(), headers: { 'content-type': 'application/json', ...(q.headers().authorization ? { authorization: q.headers().authorization } : {}) }, body: q.postData() || undefined }); return r.fulfill({ status: a.status, headers: cors, contentType: 'application/json', body: await a.text() }); });
    const up = async () => { await p.goto(U); await p.waitForFunction(() => window.DCApp && window.DCApp.activeName()); }; await up();
    return { p, g, up, top: () => p.evaluate(() => window.DCApp.activeName()), mail: (f, ...a) => p.evaluate(([f, a]) => window.keddieAccount.email[f](...a), [f, a]), info: () => p.evaluate(() => window.keddieAccount.info()), profile: () => p.evaluate(() => JSON.parse(localStorage.getItem('mycaddie.data') || '{}').profile || {}) }; }
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), last = () => m.box[m.box.length - 1];
  let a = await phone(), r; ok('an empty phone starts on Sign in, nothing pending', await a.top() === 'SignIn' && await a.mail('pending') === null);
  for (const x of ['', 'anna', 'anna@home', 'a b@c.de']) { r = await a.mail('send', x); if (r.why !== 'address') ok('refused before anything is sent: ' + x, false, r); } ok('wrong addresses never leave the phone', !m.box.length);
  a.g.dead = 1; r = await a.mail('send', 'anna@example.com'); ok('no signal is said', r.why === 'offline', r); a.g.dead = 0;
  r = await a.mail('send', ' Anna@Example.com '); ok('a code is sent', r.ok && r.email === 'anna@example.com' && r.wait === 60 && last().to === 'anna@example.com', r);
  r = await a.mail('send', 'anna@example.com'); ok('too soon: wait, with seconds', r.why === 'wait' && r.seconds >= 1, r);
  await a.up(); r = await a.mail('pending'); ok('the web app restarted meanwhile: the code step is still known', await a.top() === 'SignIn' && r && r.email === 'anna@example.com' && r.wait > 40 && r.wait <= 60 && !r.fromSettings, r);
  r = await a.mail('enter', 'anna@example.com', last().code === '000000' ? '111111' : '000000'); ok('a wrong code says so, still signed out', r.why === 'wrong' && await a.info() === null, r);
  a.g.dead = 1; r = await a.mail('enter', 'anna@example.com', last().code); ok('no signal while entering', r.why === 'offline', r); a.g.dead = 0;
  r = await a.mail('enter', 'Anna@example.com', last().code.slice(0, 3) + ' ' + last().code.slice(3)); await nap(800); ok('the right code, also with a space: signed in, on Home', r.ok && await a.top() === 'Main' && (await a.info()).email === 'anna@example.com' && (await a.info()).via === 'email', [r, await a.info()]);
  r = await a.profile(); ok('address on the profile, no pending code left', r.email === 'anna@example.com' && r.authProvider === 'email' && await a.mail('pending') === null, r);
  const id = () => a.p.evaluate(() => JSON.parse(localStorage.getItem('keddie.session')).user), first = await id();
  await a.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('keddie.session')); s.until = 0; localStorage.setItem('keddie.session', JSON.stringify(s)); }); await a.up(); await nap(1500); ok('the sign-in renews itself', await a.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('keddie.session')); return !!s && s.until > Date.now() && s.email === 'anna@example.com'; }));
  await a.p.evaluate(() => window.keddieAccount.signOut()); await nap(400); ok('logged out', await a.info() === null);
  await a.p.evaluate(() => window.DCApp.go('SignIn')); r = await a.mail('send', 'anna@example.com', true); ok('pending remembers Settings', r.ok && (await a.mail('pending')).fromSettings === true, r); r = await a.mail('enter', 'anna@example.com', last().code, true); await nap(800); ok('back in from Settings: the same account, back on Settings', r.ok && await a.top() === 'Settings' && await id() === first, [r, await a.top()]);
  await a.p.evaluate(() => window.keddieAccount.signOut()); await nap(1100); await a.mail('send', 'anna@example.com'); await a.mail('forget'); ok('change address: nothing pending', await a.mail('pending') === null);
  m.state.refuse = true; r = await a.mail('send', 'bert@example.com'); ok('the mail could not be sent: failed, nothing pending', r.why === 'failed' && await a.mail('pending') === null, r);
  ok('no errors in the app', !errs.length, errs); console.log(bad ? bad + ' failed' : 'all ok'); await br.close(); srv.close(); m.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
