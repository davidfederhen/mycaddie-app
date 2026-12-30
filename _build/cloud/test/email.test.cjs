// Signing in with a code by email, against the real sign-in server (run-auth.sh). The question that matters: one address = one account, and nobody else gets in.
const { execFileSync } = require('child_process'), A = process.env.AUTH, m = require('./fake-mail.cjs')(+process.env.MAIL, +process.env.SITE, process.env.MAILS);
let good = 0, bad = 0; const ok = (n, x, d) => { if (x) { good++; console.log('  ok   ' + n); } else { bad++; console.log('  FAIL ' + n, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); } };
const sql = (q) => execFileSync(process.env.PSQL, ['-h', process.env.PGH, '-p', process.env.PGP, '-U', 'postgres', '-Atqc', q]).toString().trim();
const post = async (p, b) => { const r = await fetch(A + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };
const ask = async (email) => { const n = m.box.length, r = await post('/otp', { email, create_user: true }); return Object.assign(r, { mail: m.box.length > n ? m.box[m.box.length - 1] : null }); };
const enter = (email, token) => post('/verify', { type: 'email', email, token });
const outside = async (sub, email) => { m.state.person = { sub, email, email_verified: true, name: 'Test Player' }; let u = A + '/authorize?provider=keycloak', r; for (let i = 0; i < 4; i++) { r = await fetch(u, { redirect: 'manual' }); const l = r.headers.get('location'); if (!l) break; if (l.includes('/site')) return Object.fromEntries(new URLSearchParams(l.split('#')[1] || l.split('?')[1])); u = l; } return { status: r.status, text: (await r.text()).slice(0, 200) }; };
const who = async (t) => (await (await fetch(A + '/user', { headers: { Authorization: 'Bearer ' + t } })).json());
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let r = await ask('new@example.com'); ok('a new address gets a code', r.s === 200 && r.mail && /^\d{6}$/.test(r.mail.code), r); ok('the code is in the subject too, and no link is in the mail', r.mail && r.mail.subject.includes(r.mail.code) && !/https?:|href/i.test(r.mail.body), r.mail && r.mail.subject);
  const wrong = await enter('new@example.com', r.mail.code === '000000' ? '111111' : '000000'); ok('a wrong code is refused', wrong.s >= 400 && !wrong.j.access_token, wrong);
  const first = await enter('new@example.com', r.mail.code); ok('the right code signs in', first.s === 200 && first.j.access_token && first.j.refresh_token && first.j.user.email === 'new@example.com', first);
  ok('a code works once', (await enter('new@example.com', r.mail.code)).s >= 400);
  await nap(1100); r = await ask('NEW@Example.com '.trim()); const again = await enter('New@example.com', r.mail.code); ok('later with capitals: the same account', again.j.user && again.j.user.id === first.j.user.id, again);
  await nap(1100); const one = await ask('new@example.com'); await nap(1100); const two = await ask('new@example.com'); ok('a second code replaces the first', one.mail.code === two.mail.code || (await enter('new@example.com', one.mail.code)).s >= 400); ok('and works', (await enter('new@example.com', two.mail.code)).s === 200);
  // Google first, then a code
  const g = await outside('g1', 'both@example.com'), gu = await who(g.access_token); ok('signed in at the other site', !!gu.id, g);
  r = await ask('both@example.com'); let e = await enter('both@example.com', r.mail.code); ok('Google first, code later: the same account', e.j.user && e.j.user.id === gu.id, [gu.id, e]);
  await nap(1100); const g2 = await who((await outside('g1', 'both@example.com')).access_token); ok('and Google still leads there afterwards', g2.id === gu.id, g2);
  // a code first, then Google
  r = await ask('mail@example.com'); e = await enter('mail@example.com', r.mail.code); const g3 = await who((await outside('g2', 'mail@example.com')).access_token); ok('code first, Google later: the same account', e.j.user && g3.id === e.j.user.id, [e, g3]);
  ok('one account per address', sql("select count(*), count(distinct lower(email)) from auth.users") === '3|3', sql("select email from auth.users"));
  // somebody else signs up with a password first
  const thief = await post('/signup', { email: 'victim@example.com', password: 'thief-password-1' }); await nap(1100); r = await ask('victim@example.com'); e = await enter('victim@example.com', r.mail && r.mail.code); ok('the owner gets in with a code although somebody signed up with their address', e.s === 200, [thief.s, r.s, e]);
  let t = await post('/token?grant_type=password', { email: 'victim@example.com', password: 'thief-password-1' }); ok('the password somebody else set for that address does not open it', t.s >= 400 && !(t.j || {}).access_token, t);
  await post('/signup', { email: 'both@example.com', password: 'thief-password-2' }); t = await post('/token?grant_type=password', { email: 'both@example.com', password: 'thief-password-2' }); ok('nobody can add a password to an existing account from outside', t.s >= 400, t);
  // what the app has to tell apart
  await nap(1100); await ask('wait@example.com'); r = await ask('wait@example.com'); ok('too soon: 429', r.s === 429, r.j); console.log('       ', JSON.stringify(r.j));
  r = await ask('no-address'); ok('not an address: 4xx', r.s >= 400 && r.s < 500, r); console.log('       ', r.s, JSON.stringify(r.j)); console.log('       ', wrong.s, JSON.stringify(wrong.j));
  m.state.refuse = true; r = await ask('gone@example.com'); ok('the mail can not be sent: an error, not a silent yes', r.s >= 400, r); console.log('       ', r.s, JSON.stringify(r.j)); m.state.refuse = false;
  console.log(`${good} ok, ${bad} failed`); m.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
