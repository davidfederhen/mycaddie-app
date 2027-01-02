// Checks src/friends.js (two players, two phones) against the real rules. Usage: TEST=friends.test.cjs POSTGREST=… sh run-sync.sh
const crypto = require('crypto'), { execFileSync } = require('child_process'), { Friends } = require('../../src/friends.js');
const sql = (q) => execFileSync(process.env.PSQL, ['-h', process.env.PGH, '-U', 'postgres', '-qtAc', q]).toString().trim();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = (sub) => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'authenticated', sub, exp: 4e9 }); return h + '.' + crypto.createHmac('sha256', process.env.SECRET).update(h).digest('base64url'); };
let bad = 0; const ok = (n, c, i) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + n + (c ? '' : ' | ' + JSON.stringify(i === undefined ? '' : i).slice(0, 500))); };
const store = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => delete m[k] }; };
let clock = Date.now();
function phone(user, handle, name) {
  const ls = store(), g = { log: [], told: 0 }; ls.setItem('mycaddie.data', JSON.stringify({ profile: { handle, name } }));
  g.f = new Friends({ ls, user, limit: (x) => { g.limit = x; }, now: () => clock, changed: () => g.told++, rpc: async (fn, args) => { g.log.push(fn); if (g.dead) throw new TypeError('no signal'); if (g.slow) await g.slow;
    const r = await fetch(process.env.REST + '/rpc/' + fn, { method: 'POST', headers: { Authorization: 'Bearer ' + jwt(user), 'Content-Type': 'application/json' }, body: JSON.stringify(args) }), t = await r.text(); if (!r.ok) throw new Error(t); return t ? JSON.parse(t) : null; } });
  g.ls = ls; g.is = (h, n) => ls.setItem('mycaddie.data', JSON.stringify({ profile: { handle: h, name: n } })); return g;
}
const user = () => { const u = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${u}')`); return u; }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const card = (u, day, extra = '{}') => { const r = crypto.randomUUID(), c = crypto.randomUUID(); sql(`insert into rounds(id,started_by,local_id,played_on,tee_time,course) values ('${r}','${u}','l${r.slice(0, 8)}','${day}','08:41','{"course":"Black Mountain · East","courseId":"th-bm/east","club":"Black Mountain"}'); insert into cards(id,round_id,owner,keeper,signed_at,data) values ('${c}','${r}','${u}','${u}',now(),'{"total":82,"par":72,"from":10,"complete":true,"holes":[{"score":5,"putts":2}],"route":{"v":1,"s":["abc"],"h":[]}}'::jsonb||'${extra}')`); return c; };
(async () => {
  const D = user(), A = user(), d = phone(D, 'David', 'David F'), a = phone(A, 'anna', '');
  ok('empty before the first look', d.f.list().requests.length === 0 && d.f.feed().length === 0 && d.f.username().state === 'wait');
  await d.f.refresh(); await a.f.refresh(); ok('the username is registered by itself', d.f.username().state === 'ok' && sql(`select handle from profiles where id='${D}'`) === 'david');
  const n = d.log.length; await d.f.refresh(); ok('not asked twice within ten seconds', d.log.length === n); clock += 11000; await d.f.refresh(); ok('later yes, but the username only once', d.log.filter((x) => x === 'set_me').length === 1 && d.log.length > n);
  const x = phone(user(), 'DAVID', 'Other'); await x.f.refresh(); ok('somebody else\'s username: taken', x.f.username().state === 'taken'); x.is('other', 'Other'); ok('changed: waits', x.f.username().state === 'wait'); clock += 11000; await x.f.refresh(); ok('and is ok', x.f.username().state === 'ok');
  const none = phone(user(), '', 'Nobody'); await none.f.refresh(); ok('no username: not registered, everything else works', none.f.username().state === 'none' && !none.log.includes('set_me'));
  const c1 = card(D, '2026-12-29'), c2 = card(D, '2026-12-30'); card(D, '2026-12-31', '{"seenBy":"me"}');
  let s = await a.f.search('david'); ok('search finds him', s.length === 1 && s[0].id === D && s[0].follow === 'none' && s[0].name === 'David F', s);
  await a.f.follow(D, s[0]); ok('asked, shown at once with his name', a.f.list().asked[0] === D && a.f.person(D).name === 'David F' && a.f.feed().length === 0);
  clock += 11000; await d.f.refresh(); let l = d.f.list(); ok('he sees the request, a player without a name goes by the username', l.requests[0] === A && d.f.person(A).name === '@anna', l);
  // no signal
  d.dead = true; let e = null; const p = d.f.answer(A, true).catch((q) => { e = q; }); ok('confirm shows at once', d.f.list().followers[0] === A && !d.f.list().requests.length); await p; ok('no signal: taken back, and the screen is told', !!e && d.f.list().requests[0] === A && !d.f.list().followers.length); d.dead = false;
  // an old answer on its way must not undo the tap
  let go; d.slow = new Promise((r) => { go = r; }); clock += 11000; const old = d.f.refresh(); d.slow2 = 1; const an = d.f.answer(A, true); ok('tap while a look is on its way', d.f.list().followers[0] === A); go(); d.slow = null; await an; await old; await wait(300); ok('stays confirmed', d.f.list().followers[0] === A && !d.f.list().requests.length);
  ok('and offers to follow back', d.f.list().back[0].id === A);
  // the quick check while a screen is open: rounds only when the players I follow have changed, an old answer never undoes a tap
  let g0 = a.log.length; await a.f.glance(); ok('quick check: confirmed, the rounds come along', a.f.list().following[0] === D && a.f.feed().length > 0 && a.log.slice(g0).join() === 'my_follows,friends_rounds', a.log.slice(g0)); g0 = a.log.length; const was = a.told; await a.f.glance(); ok('nothing new: one small question, no redraw', a.log.slice(g0).join() === 'my_follows' && a.told === was, a.log.slice(g0));
  g0 = a.log.length; clock += 11000; const q1 = a.f.glance(), q2 = a.f.refresh(); await q1; await q2; ok('a full look during a quick one still happens', a.log.slice(g0).includes('friends_rounds'), a.log.slice(g0));
  clock += 11000; await a.f.refresh(); l = a.f.list(); ok('she follows now, with news', l.following[0] === D && l.news[0].who === D && l.news[0].kind === 'yes' && !l.asked.length, l);
  const f = a.f.feed(); ok('his rounds, newest first, not the private one', f.map((r) => r.id).join() === 'f' + c2 + ',f' + c1, f.map((r) => r.id));
  ok('shaped like the own rounds', f[0].friend && f[0].player.id === D && f[0].date === '2026-12-30' && f[0].courseId === 'th-bm/east' && f[0].from === 10 && f[0].holes[0].score === 5 && f[0].route.v === 1 && f[0].teeTime === '' && f[0].total === 82, f[0]);
  const page = await a.f.page(D); ok('his page', page.name === 'David F' && page.follow === 'following' && page.rounds.length === 2 && page.count === 2, page);
  a.dead = true; ok('without signal the last state stays', a.f.feed().length === 2 && a.f.list().following[0] === D); a.dead = false;
  const t0 = a.told; clock += 11000; await a.f.refresh(); ok('nothing new: the screens aren\'t redrawn', a.told - t0 <= 1);
  await a.f.unfollow(D); ok('unfollow: his rounds are gone at once', !a.f.feed().length && !a.f.list().following.length); await wait(300);
  await d.f.answer(A, false); ok('he removes a follower', !d.f.list().followers.length); await wait(200);
  clock += 40 * 864e5; ok('old news leaves', !a.f.list().news.length);
  // changing the username (010)
  const nm = async (h) => { clock += 11000; d.is(h, 'David F'); await d.f.refresh(); return d.f.username(); }, code = d.f.code(); ok('the code of the link is on the phone', /^[0-9a-f]{12}$/.test(code), code);
  await nm('dave'); let ch = await d.f.changes(); ok('one change, one left', ch.handle === 'dave' && ch.left === 1 && ch.again === null, ch); ok('old link, with and without the code', (await a.f.inviter('david', code)).id === D && (await a.f.inviter('david')).name === 'David F');
  await nm('dfed'); ch = await d.f.changes(); ok('none left, and when', ch.left === 0 && Date.parse(ch.again) > Date.now() + 80 * 864e5, ch); ok('says so while typing', await d.f.check('fourth') === 'limit' && await d.f.check('dave') === 'mine');
  const un = await nm('fourth'); ok('a third change: the username from before is back, the screen is told', un.handle === 'dfed' && un.state === 'ok' && JSON.parse(d.ls.getItem('mycaddie.data')).profile.handle === 'dfed' && d.limit.handle === 'dfed' && d.f.code() === code, [un, d.limit]);
  const k = d.log.filter((x) => x === 'set_me').length; clock += 11000; await d.f.refresh(); ok('and it isn\'t tried again', d.log.filter((x) => x === 'set_me').length === k);
  const mm = JSON.parse(d.ls.getItem('keddie.friends')); delete mm.me.code; d.ls.setItem('keddie.friends', JSON.stringify(mm)); clock += 11000; await d.f.refresh(); ok('a phone from before 010 gets the code later', d.f.code() === code);
  const other = new Friends({ ls: a.ls, user: D, rpc: async () => null }); ok('another account on the phone sees nothing of it', !Object.keys(other.list().asked).length && !other.feed().length);
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e); process.exit(1); });
