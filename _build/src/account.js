/* Keddie accounts (step 1, 2026-12-28): sign in with Apple or Google, then keep the rounds and photos in the account the same as on this phone (cloud.js, photos.js, tracks.js).
   Plan: https://claude.ai/artifact/XoifqbPNfS5eWwiAobyVdN. Ways in: the first start on a new phone, the account row in Settings, and the test tools on Home.
   Without a sign-in nothing here talks to the internet and nothing changes for the player.

   Google, web app at app.keddie.app: straight to Google, back with #id_token=… for this one sign-in (state and nonce), like the iPhone app. Google's page then shows keddie.
   Google, web app at the old address (github.io): through Supabase, back with ?code=…, which only this phone can exchange (PKCE). Google's page shows the Supabase address there.
   iPhone app: Apple and Google through native/…/KeddieSignIn.swift. Apple in the web app comes later (needs a key renewed every 6 months).
   Address, key and client IDs are public by design. Secrets live only in Supabase, never here. */
(function () {
  var URL_ = 'https://elldqzwzjctpetytonwq.supabase.co', KEY = 'sb_publishable_2rMJoXpTZQ-w8Y33Dr2TKw_Y-WgE8Ra';
  var GOOGLE_IPHONE = '362027451374-f6ul36evju0kq7659qd81g2dao7u9r3d.apps.googleusercontent.com';
  var GOOGLE_WEB = '362027451374-rnu751c3volsq525fgp5v4gpe2v6mnlo.apps.googleusercontent.com', DIRECT = location.hostname === 'app.keddie.app';   // DIRECT: Google only sends players back to addresses entered for this client
  var SESSION = 'keddie.session', FIRST = 'keddie.first', LATER = 'keddie.later', PKCE = 'keddie.pkce', LEAVING = 'keddie.leaving', MAIL = 'keddie.mail', LOCK = 'keddie.locked', DATA = 'mycaddie.data';
  var C = window.Capacitor, native = !!(C && C.isNativePlatform && C.isNativePlatform());
  var own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieSignIn') && C.Plugins && C.Plugins.KeddieSignIn;

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function session() { return read(SESSION); }
  function b64(bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function random(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function uuid() { var b = random(16); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------------------------------------------------------------- the first start
  // A phone without any keddie data starts on the Sign in screen until the player signed in or tapped "Not now" (David, 2026-12-28: no forced sign-up). Everybody else starts on Home as always.
  // This file runs before dcapp.js, which reads DC_APP.start.
  if (!session() && !localStorage.getItem(LATER) && (localStorage.getItem(FIRST) || !localStorage.getItem(DATA)) && window.DC_APP) { localStorage.setItem(FIRST, '1'); window.DC_APP.start = 'SignIn'; }
  // LOCK (David, 2027-01-01, "Only after logging out"): after the player's own tap on Log out the phone shows nothing but the Sign in screen until somebody signs in, also after a restart.
  // Only logOut() sets it. A sign-in that ran out, no signal or a deleted account never lock anybody out. dcapp.js asks locked() before it opens a screen
  function locked() { return !session() && !!localStorage.getItem(LOCK); }
  function shut() { var on = locked(); document.documentElement.toggleAttribute('data-k-locked', on); return on; }   // the attribute takes "Not now" and the back arrow off the Sign in screen
  if (shut() && window.DC_APP) window.DC_APP.start = 'SignIn';
  function decided() { localStorage.removeItem(FIRST); localStorage.setItem(LATER, '1'); }
  function skip() { if (locked()) return; decided(); window.DCApp.go('Main'); }

  // ---------------------------------------------------------------- the session
  async function auth(path, body, token) {
    var r = await fetch(URL_ + '/auth/v1/' + path, { method: 'POST', headers: Object.assign({ apikey: KEY, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body || {}) });
    var j = null; try { j = JSON.parse(await r.text()); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error((j && (j.msg || j.error_description || j.message)) || 'http ' + r.status), { status: r.status, kind: (j && j.error_code) || '' }); return j;
  }
  // counts from when the answer came in, so a phone with a wrong clock works too
  // the button used for this sign-in: google, apple or email. Not app_metadata.provider, which stays the account's first one. Sessions from before this line: from the token, or '' if it doesn't say
  function button(s) {
    if (!s) return ''; if (s.how) return s.how;
    try { var m = (JSON.parse(atob(s.access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).amr || [])[0].method; return m === 'otp' ? 'email' : m === 'oauth' && s.via !== 'email' ? s.via : ''; } catch (e) { return ''; }
  }
  function store(j, how) { localStorage.removeItem(MAIL); localStorage.removeItem(LOCK); var s = { access: j.access_token, refresh: j.refresh_token, until: Date.now() + (j.expires_in || 3600) * 1000, user: j.user.id, email: j.user.email || '', via: (j.user.app_metadata || {}).provider || '', how: how || '' }; localStorage.setItem(SESSION, JSON.stringify(s)); decided(); shut(); return s; }
  // a fresh sign-in. If the rounds on this phone are another player's, they are put away first (away.js). Never during a round: it would be gone from the course
  async function welcome(j, how) {
    var was = window.keddieAway ? window.keddieAway.owner() : '', other = !!was && was !== j.user.id, moved = false;
    try { if (other && playing()) throw new Error('round'); if (window.keddieAway) moved = await window.keddieAway.arrive(j.user.id, (j.user.app_metadata || {}).provider); }
    catch (e) {
      auth('logout?scope=local', {}, j.access_token).catch(function () {}); console.warn('other account', e); why = 'away ' + String((e && (e.name + ' ' + e.message)) || e).slice(0, 60);
      toast(e.message === 'round' ? 'A round is going on. Log in with the account it was started with' : 'This phone has no room for a second account. Log in with the first one', 'warn'); throw Object.assign(new Error(why), { told: true });
    }
    return Object.assign(store(j, how), { moved: moved });
  }
  var renewing = null;
  function token() {
    var s = session(); if (!s) return Promise.reject(Object.assign(new Error('signed out'), { status: 401 }));
    if (s.until - Date.now() > 60000) return Promise.resolve(s.access);
    if (!renewing) renewing = auth('token?grant_type=refresh_token', { refresh_token: s.refresh }).then(function (j) { var n = session(); if (!n || n.user !== s.user) throw new Error('signed out'); return store(Object.assign({ user: { id: s.user, email: s.email, app_metadata: { provider: s.via } } }, j), button(s)).access; }, function (e) {
      // only a clear "no" ends the session; no signal or a busy server doesn't. Rounds stay on the phone in every case
      if (e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 408) { var l = goodbye(s); if (l && l.sent) gone(); else { drop(); toast(l ? 'Log in again to finish deleting your account' : 'Log in again to keep saving your rounds', 'warn'); } }
      throw e;
    }).finally(function () { renewing = null; });
    return renewing;
  }
  function drop() { ask = false; localStorage.removeItem(SESSION); stop(); writeProfile(function (p) { delete p.email; delete p.authProvider; }); tell(); }
  function writeProfile(fn) { var d = read(DATA) || {}; d.profile = d.profile || {}; fn(d.profile); localStorage.setItem(DATA, JSON.stringify(d)); redraw(); }

  // ---------------------------------------------------------------- signing in
  var opening = false, home = false;   // home = opened from Settings (the screen has a back arrow then), so the player goes back there
  async function signIn(who) {
    if (opening) return; opening = true; home = !!document.querySelector('[data-screen="SignIn"] a[aria-label="Back to settings"]');
    try {
      if (own) {
        var a = who === 'apple' ? await own.apple() : await own.google({ clientId: GOOGLE_IPHONE });
        var body = { provider: who, id_token: a.idToken, nonce: a.nonce }; if (a.accessToken) body.access_token = a.accessToken;
        var got = await auth('token?grant_type=id_token', body), meta = (got.user && got.user.user_metadata) || {}; arrived(await welcome(got, who), a.name || meta.full_name || meta.name);   // Google's sign-in on the iPhone gives no name, the server knows it. Apple names the player only the first time
      } else if (native) toast('Update keddie first, this version can’t sign in yet', 'warn');
      else if (who === 'google') {
        var v = b64(random(32)), h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)), state = DIRECT ? b64(random(16)) : undefined; localStorage.setItem(PKCE, JSON.stringify({ v: v, at: Date.now(), home: home, state: state }));
        // Google puts the fingerprint of v into its answer, Supabase compares it with v itself: an answer stolen elsewhere is worth nothing here
        if (DIRECT) location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: GOOGLE_WEB, redirect_uri: location.origin + '/', response_type: 'id_token', scope: 'openid email profile', state: state, prompt: 'select_account',
          nonce: Array.prototype.map.call(new Uint8Array(h), function (x) { return (x + 256).toString(16).slice(1); }).join('') }));
        else location.assign(URL_ + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(new URL('./', location.href.split(/[?#]/)[0]).href) + '&code_challenge=' + b64(new Uint8Array(h)) + '&code_challenge_method=s256&prompt=select_account');
      }
    } catch (e) { failed(e); }
    opening = false;
  }
  function failed(e) { if (e && (e.code === 'cancelled' || e.told)) return; console.warn('sign in', e); why = String((e && (e.message || e.code)) || e).slice(0, 80); toast(navigator.onLine === false || e instanceof TypeError ? 'No connection. Try again when you have signal' : 'That didn’t work. Please try again', 'bad'); }
  var why = '';

  // By email: a 6-digit code, no password ever. The same address always leads to the same account, also after Google (checked against the real server: cloud/test/email.test.cjs).
  // The Sign in screen draws the steps and calls these; they never throw. MAIL remembers the address, because fetching the code from the mail app can restart the web app: pending() brings the code step back.
  // Answers: { ok: true } or { ok: false, why }. why = address (not an address), wait (too soon, with wait = seconds left), wrong (wrong or too old), offline, failed
  var GAP = 60, VALID = 36e5;   // as set in Supabase: a minute between two mails, a code works for an hour
  function clean(a) { return String(a || '').trim().toLowerCase(); }
  function pending() { var m = read(MAIL); if (!m) return null; if (session() || !(Date.now() - m.at < VALID)) { localStorage.removeItem(MAIL); return null; } return { email: m.email, wait: Math.max(0, Math.min(GAP, Math.ceil(GAP - (Date.now() - m.at) / 1000))), fromSettings: !!m.home }; }
  function no(e, wrong) {
    console.warn('sign in by email', e); why = String((e && (e.kind || e.message)) || e).slice(0, 80);
    if (navigator.onLine === false || e instanceof TypeError) return { ok: false, why: 'offline' };
    if (e.status === 429) return { ok: false, why: 'wait', wait: Math.max(1, +(/after (\d+) sec/.exec(e.message) || [])[1] || GAP) };
    if (wrong && e.kind === 'otp_expired') return { ok: false, why: 'wrong' };
    return { ok: false, why: e.status === 400 && /validation_failed|email_address_invalid/.test(e.kind) ? 'address' : 'failed' };
  }
  async function sendCode(address, fromSettings) {
    var a = clean(address); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a)) return { ok: false, why: 'address' };
    try { await auth('otp', { email: a, create_user: true }); } catch (e) { return no(e); }
    localStorage.setItem(MAIL, JSON.stringify({ email: a, at: Date.now(), home: !!fromSettings })); return { ok: true, email: a, wait: GAP };
  }
  async function enterCode(address, code, fromSettings) {
    var c = String(code || '').replace(/\D/g, ''); if (c.length !== 6) return { ok: false, why: 'wrong' }; if (opening) return { ok: false, why: 'failed' }; opening = true;
    try { var j = await auth('verify', { type: 'email', email: clean(address), token: c }); home = !!fromSettings; arrived(await welcome(j, 'email')); return { ok: true }; } catch (e) { return no(e, true); } finally { opening = false; }
  }
  // back from Google. The address is cleaned at once, so a reload can't send the used code again
  function comingBack() {
    var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), code = q.get('code'), id = DIRECT ? h.get('id_token') : null, err = q.get('error_description') || h.get('error_description') || q.get('error') || h.get('error'), p = read(PKCE);
    if (!code && !id && !err) return; history.replaceState(null, '', location.pathname); localStorage.removeItem(PKCE);
    if (!p || Date.now() - p.at > 36e5 || (p.state && p.state !== h.get('state'))) return;   // not started here
    home = !!p.home; if (home) ready(function () { window.DCApp.go('Settings'); });
    if (err) { if (!/denied/i.test(err + q.get('error') + h.get('error'))) ready(function () { failed(new Error(err)); }); return; }   // denied = the player pressed Cancel at Google
    var over = false; ready(function () { if (!over && !session()) toast('Signing you in …', 'tip'); });   // over: a quick refusal can be there before the app is, and this would cover its message
    (id ? auth('token?grant_type=id_token', { provider: 'google', id_token: id, nonce: p.v }) : auth('token?grant_type=pkce', { auth_code: code, code_verifier: p.v })).then(async function (j) { var s = await welcome(j, 'google'), m = j.user.user_metadata || {}; ready(function () { arrived(s, m.full_name || m.name); }); }, function (e) { over = true; ready(function () { failed(e); }); });
  }
  function ready(fn) { if (window.DCApp && window.DCApp.activeName && window.DCApp.activeName()) fn(); else setTimeout(function () { ready(fn); }, 100); }
  function arrived(s, name) {
    document.querySelectorAll('[data-account-toast]').forEach(function (e) { e.remove(); });
    writeProfile(function (p) { p.email = s.email; p.authProvider = s.via; if (name && !(p.name || p.firstName || p.lastName)) { var n = String(name).trim().split(/\s+/); p.lastName = n.length > 1 ? n.pop() : ''; p.firstName = n.join(' '); p.name = (p.firstName + ' ' + p.lastName).trim(); } });
    start(); nameShown = false; if (names() && !handle() && !goodbye(s) && !sync.status().here && window.DCApp.activeName() === 'SignIn') hold(); else away();
    if (goodbye(s)) { sure = true; setTimeout(open, 450); return; }   // deleting was interrupted and the sign-in ran out: ask again
    var st = sync.status();
    if (!st.ok && !st.here) { sync.approve(); soon(0); }   // no rounds on this phone: nothing to ask, fetch what the account has
    if (st.ok || !st.here) { first = true; if (s.moved) toast('Signed in. The other player’s rounds are put away', 'tip'); else toast('Signed in'); return; }
    var me = sync; Promise.race([Promise.all([checking, new Promise(function (ok) { setTimeout(ok, 450); })]), new Promise(function (ok) { setTimeout(ok, 4000); })]).then(function () { if (sync !== me) return; if (sync.status().ok) { first = true; toast('Signed in'); } else open(); });
  }
  // ---------------------------------------------------------------- the username step (W563, David 2027-01-01)
  // The Sign in screen draws it whenever nameNow() is true and calls nameDone() after writing profile.handle. Here: when that screen opens.
  // Once per start or sign-in, and only from Home or Settings: never over a round, a question, a sheet or somebody typing, never without signal, never before the account's own data is here (the username may be in it)
  var nameShown = false, holding = 0;   // holding = signed in on an empty phone, the Sign in screen stays until it is known whether a username is missing
  function names() { var s = window.DC_SCREENS && window.DC_SCREENS.SignIn; return !!s && /nameDone/.test(s.js || ''); }   // a Sign in screen without the step must never open for somebody who is signed in
  function handle() { return String(((read(DATA) || {}).profile || {}).handle || '').trim(); }
  function nameNow() { var s = session(); return !!s && !goodbye(s) && !!sync && sync.status().ok && !!last.at && !handle() && !sync.cleared(); }   // cleared: the app data was reset, the username is on its way back
  function naming() { var s = session(); return names() && !nameShown && !!s && !goodbye(s) && !handle() && navigator.onLine !== false && !waits(); }   // still to come: an invite or a card waits for it
  function away() { holding = 0; if (window.DCApp.activeName() === 'SignIn') window.DCApp.go(home ? 'Settings' : 'Main'); }
  function hold() {
    var me = holding = Date.now(); (function look() {
      if (holding !== me) return; if (!session() || window.DCApp.activeName() !== 'SignIn') { holding = 0; return; }
      if (nameNow() && !waits()) { holding = 0; nameShown = true; return; }
      if (last.at || last.error || Date.now() - me > 5000) { away(); return; } setTimeout(look, 100);
    })();
  }
  function nameStep() {
    var at = window.DCApp.activeName(); if (nameShown || holding || !/^(Main|Settings)$/.test(at) || !naming() || running || last.error || !nameNow() || playing() || asks() || box || !calm()) return;
    nameShown = true; home = at === 'Settings'; window.DCApp.go('SignIn');
  }
  function nameDone() { nameShown = true; away(); if (sync && look()) soon(0); }

  // Log out asks first (the question: inside()). Meanwhile a last save runs, so the number of rounds that aren't saved can still go down
  var ask = false;
  function signOut() { if (!session()) return; if (leaving || leaveErr || goodbye(session())) { open(); return; } ask = true; open(); if (!playing()) { picsFrom = 0; run(); } }
  function logOut() {
    var s = session(); if (!s || playing()) return; localStorage.setItem(LOCK, JSON.stringify({ user: s.user, via: s.via, how: button(s), at: Date.now() })); localStorage.removeItem(MAIL); try { sessionStorage.removeItem('mycaddie.signInFrom'); } catch (e) {}
    drop(); shut(); close(); auth('logout?scope=local', {}, s.access).catch(function () {}); window.DCApp.go('SignIn'); toast('Logged out');
  }
  // a round that is going on (the rules of "Continue" on Play): no logging out then, there may be no signal on the course to get back in
  function playing() { return !!liveId(); }
  function liveId() {
    var nr = read('mycaddie.nextRound'), t = nr && nr.course ? Date.parse(nr.at || '') : NaN, lh = read('mycaddie.liveHole') || {}; if (isNaN(t) || Date.now() - t > 16 * 36e5) return '';
    var id = 'l' + t, rec = ((read(DATA) || {}).rounds || []).find(function (r) { return r && r.id === id; });
    return lh.id === id && !(rec && (rec.complete || rec.pars)) && !(!rec && (lh.had || Date.now() - t > 2 * 36e5)) ? id : '';
  }

  // ---------------------------------------------------------------- deleting the account
  // Photo files first (the database can't delete them and refuses while some are left), then everything else in one step. Rounds and photos on the phone stay.
  // LEAVING remembers the yes: from then on nothing is saved any more, and an interrupted deletion goes on at the next start or when the signal is back.
  // sent = the last step went out. If the sign-in is refused after that, the account is gone and only the answer got lost.
  var sure = false, leaving = false, leaveErr = false;   // sure = the question is showing
  function goodbye(s) { var l = read(LEAVING); return s && l && l.user === s.user ? l : null; }
  async function leave() {
    var s = session(); if (!s || leaving) return; leaving = true; leaveErr = false; sure = false;
    if (!goodbye(s)) localStorage.setItem(LEAVING, JSON.stringify({ user: s.user })); stop(); paint(); tell();
    try {
      await Promise.race([Promise.all(work), new Promise(function (ok) { setTimeout(ok, 15000); })]);   // let a save that is on its way finish
      var files = window.keddiePhotos.rest({ url: URL_, key: KEY, user: s.user, token: token });
      for (var i = 0; ; i++) {
        await files.clear(); var t = await token(); localStorage.setItem(LEAVING, JSON.stringify({ user: s.user, sent: true }));
        var r = await fetch(URL_ + '/rest/v1/rpc/delete_my_account', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' }); if (r.ok) break;
        var why_ = await r.text(); localStorage.setItem(LEAVING, JSON.stringify({ user: s.user })); if (i > 3 || !/delete_photos_first/.test(why_)) throw new Error('http ' + r.status + ' ' + why_.slice(0, 60));   // photos_first: another phone sent one meanwhile
      }
      leaving = false; gone();
    } catch (e) { leaving = false; if (!session()) { close(); return; } leaveErr = true; console.warn('delete account', e); why = String(e && e.message || e).slice(0, 80); paint(); tell(); }
  }
  function gone() { [LEAVING, 'keddie.cloud', 'keddie.cloud.photos', 'keddie.cloud.tracks'].forEach(function (k) { localStorage.removeItem(k); }); leaveErr = false; drop(); close(); toast('Account deleted. Your rounds stay on this phone'); }

  // ---------------------------------------------------------------- Reset for phone and account (David, 2027-01-02)
  // clean() = what the screen's Reset does on the phone; called only once the account is empty. Shows no message itself. Answers { ok: true } or { ok: false, why }: round (one is going on), offline, failed
  var clearing = false;
  async function clearAll(clean) {
    var s = session(); if (!s || goodbye(s) || leaving || clearing) return { ok: false, why: 'failed' }; if (playing()) return { ok: false, why: 'round' }; if (navigator.onLine === false) return { ok: false, why: 'offline' };
    if (!sync) start(); if (!sync) return { ok: false, why: 'failed' }; var mine = sync, out; clearing = true; stop();
    try {
      await Promise.race([Promise.all(work), new Promise(function (ok) { setTimeout(ok, 15000); })]);   // let a save that is on its way finish
      var a = await mine.clear(clean); if (window.keddiePhotos) window.keddiePhotos.forget(localStorage, s.user, a.files, a.clears);
      writeProfile(function (p) { p.email = s.email; p.authProvider = s.via; }); redraw(); out = { ok: true };
    } catch (e) { console.warn('reset', e); why = 'reset ' + String(e && e.message || e).slice(0, 80); out = { ok: false, why: navigator.onLine === false || e instanceof TypeError ? 'offline' : 'failed' }; }
    clearing = false; if (session()) { start(); soon(0); } tell(); return out;
  }

  // ---------------------------------------------------------------- keeping rounds the same
  var sync = null, pics = null, ways = null, waysErr = '', picsOn = false, picsNext = 0, picsWait = 0, picsErr = '', picsFrom = 0, stale = false, running = false, seen = null, tick = null, next = 0, wait = 0, last = { at: 0, error: '' }, work = [], first = false;   // work = what is being sent right now, first = the first save after a sign-in
  function start() {
    var s = session(); if (!s || !window.keddieCloud || clearing) return; stop();
    sync = new window.keddieCloud.Sync({ ls: localStorage, user: s.user, uuid: uuid, onApply: redraw, live: liveId, onCleared: function () { toast('Your data was cleared on another device', 'tip'); }, api: window.keddieCloud.rest({ url: URL_, key: KEY, user: s.user, token: token }) });
    var me = sync; last = { at: 0, error: '' }; picsFrom = 0; picsNext = 0; picsWait = 0; picsErr = '';
    pics = window.keddiePhotos && new window.keddiePhotos.Photos({ ls: localStorage, user: s.user, uuid: uuid, ready: window.keddiePics ? window.keddiePics.whenReady : null, api: window.keddiePhotos.rest({ url: URL_, key: KEY, user: s.user, token: token }),
      go: function () { return sync === me && !running && !document.hidden; },   // scores first: pauses after the current photo
      wiped: function () { return sync === me && me.cleared(); },
      calm: function () { return !keeps() || calm(); }, onApply: function () { if (keeps()) redraw(); else stale = true; } });
    ways = window.keddieTracksCloud && new window.keddieTracksCloud.Tracks({ ls: localStorage, user: s.user, phone: window.keddieTracksCloud.phone(), api: window.keddieTracksCloud.rest({ url: URL_, key: KEY, user: s.user, token: token }), go: function () { return sync === me && !document.hidden && !goodbye(session()); } }); waysErr = '';
    seen = snap(); if (goodbye(s)) return;   // the account is being deleted: nothing is saved any more
    sync.noticed(); next = 1; wait = 0; tick = setInterval(beat, 2000); beat();
    // rounds on the phone, no yes yet: look at what the account has. All of them in there already = nothing to ask (David, 2026-12-31). Otherwise nothing goes up before the player taps Sync:
    // it may be somebody else's account
    checking = me.status().ok || !me.status().here ? null : me.compare().then(function (x) { if (sync !== me || goodbye(session())) return; if (x.same && !me.status().ok) { me.approve(); me.noticed(); soon(0); } paint(); }, function () {});
  }
  var checking = null;
  function stop() { clearInterval(tick); tick = null; sync = null; pics = null; ways = null; picsOn = false; }
  // these screens hold on to the photos they read when they opened, so they are rebuilt at once
  function keeps() { return /^(RoundRecord|Profile)$/.test(window.DCApp.activeName() || ''); }
  function track(p) { var q = p.then(function () {}, function () {}).then(function () { work.splice(work.indexOf(q), 1); }); work.push(q); return p; }
  function runPics() {
    if (!pics || picsOn || running || document.hidden) return; var mine = pics; picsOn = true; picsFrom = Date.now(); picsNext = picsFrom + 3e5;
    var showing = setInterval(paint, 500), done = function () { clearInterval(showing); if (pics !== mine) return false; picsOn = false; return true; };
    track(mine.run()).then(function () { if (!done()) return; picsWait = 0; picsErr = ''; if (mine.left) picsNext = 0; paint(); }, function (e) { if (!done()) return; picsErr = String(e && e.message || e).slice(0, 80); picsWait = Math.min(3e5, picsWait * 2 || 15000); picsNext = Date.now() + picsWait; paint(); });
  }
  // the recorder's points, after the rounds. No signal: the next save tries again
  function runWays() { if (!ways) return; var mine = ways; track(mine.run()).then(function () { waysErr = ''; }, function (e) { if (ways === mine) waysErr = String(e && e.message || e).slice(0, 80); }); }
  function soon(ms) { next = next ? Math.min(next, Date.now() + ms) : Date.now() + ms; }
  // CardOffer listens for itself: built anew it would lose the ticks, and what comes after "Save"
  // How often to ask the server for news of others: every 5 s while a screen that shows them is open and somebody uses the phone (David, 2027-01-02: two players side by side), every 10 s on Home,
  // every 2 minutes otherwise, in a round and after 3 minutes without a touch. friends.js, reactions.js and partners.js go by this
  var touched = Date.now(), PACE = { Main: 1e4, Profile: 5e3, PublicProfile: 5e3, Notifications: 5e3, RoundRecord: 5e3 };
  ['pointerdown', 'keydown', 'scroll'].forEach(function (e) { document.addEventListener(e, function () { touched = Date.now(); }, { capture: true, passive: true }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) touched = Date.now(); });
  function pace() { return !document.hidden && navigator.onLine !== false && Date.now() - touched < 18e4 && PACE[window.DCApp && window.DCApp.activeName && window.DCApp.activeName()] || 12e4; }
  // pulling a screen down: everything at once, own rounds and the news of others
  function lookNow() { if (!session()) return; run(); ['Friends', 'Reactions', 'Partners', 'People'].forEach(function (k) { var x = window['keddie' + k]; if (x && x.refresh) x.refresh(true); }); }
  // rebuilds the screen. Not while the ring of a pulled-down screen turns (0.9 s), or the page would jump back early (W585)
  function redraw() { if (document.querySelector('[data-ptr-spin]')) { setTimeout(redraw, 150); return; } seen = snap(); if (window.DCApp && window.DCApp.activeName && window.DCApp.activeName() && window.DCApp.activeName() !== 'CardOffer') window.DCApp.refresh(); }
  // incoming rounds redraw the open screen, so wait while the player types or has a sheet open
  function calm() { var a = document.activeElement, n = window.DCApp && window.DCApp.activeName && window.DCApp.activeName(), el = n && window.DCApp.layerOf(n); return !!el && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && !el.querySelector('[aria-modal="true"]'); }
  // screens save straight to localStorage, so look for a difference instead of asking each of them to report it
  function snap() { return localStorage.getItem(DATA) + '|' + localStorage.getItem('mycaddie.notesSeen'); }   // the second one: notifications looked at, for the red dot on the other phone
  function look() { var now = snap(); if (now === seen) return false; seen = now; sync.noticed(); return true; }
  function beat() { if (!sync || document.hidden) return; if (look()) soon(3000); if (next && Date.now() >= next && calm()) run(); nameStep();
    if (stale && !picsOn && calm() && window.DCApp.activeName() !== 'RoundHole') { stale = false; redraw(); }   // photos came in: show them, but never in the middle of a round
    if (pics && last.at) { if (pics.look() && !picsWait) picsNext = Math.min(picsNext, picsFrom + 10000); if (!picsOn && Date.now() >= picsNext) runPics(); } }
  function run() {
    if (!sync || !sync.status().ok || goodbye(session())) return Promise.resolve(); var mine = sync; next = Date.now() + 3e5; running = true;
    var showing = setInterval(paint, 500), done = function () { clearInterval(showing); running = false; }; paint();
    return track(mine.run()).then(function () { done(); if (sync !== mine) return; wait = 0; last = { at: Date.now(), error: '' }; paint(); runWays(); if (first) { first = false; if (asks() && calm() && window.DCApp.activeName() !== 'RoundHole') open(); }   // a question right after signing in or the first save comes up by itself
      if (Date.now() > picsFrom + 60000 || picsLeft()) runPics(); }, function (e) {
      done(); if (sync !== mine) return; last.error = String(e && e.message || e).slice(0, 80); wait = Math.min(3e5, wait * 2 || 15000); next = Date.now() + wait; paint();
      if (e && (e.status === 401 || e.code === '23503')) { var s = session(); if (s) { s.until = 0; localStorage.setItem(SESSION, JSON.stringify(s)); } }   // too old, or the account is gone (23503, deleted on another phone): ask for a new one next time, which then says so
    });
  }
  function picsLeft() { var s = pics && pics.status(); return !!s && s.saved < s.here; }
  window.addEventListener('online', function () { if (leaveErr) { leave(); return; } wait = 0; picsWait = 0; picsFrom = 0; if (sync) soon(0); });
  document.addEventListener('visibilitychange', function () { if (!sync || goodbye(session())) return; if (document.hidden) { if (pics) pics.look(); if (look() || sync.status().saved < sync.status().here) run(); } else { picsFrom = 0; soon(500); } });

  // ---------------------------------------------------------------- the sheet (first version, the design thread draws the final one)
  var box = null;
  var P = 'display:block;width:66.667%;margin:0 auto;height:52px;border:0;border-radius:26px;font:700 16px Inter,system-ui,sans-serif;cursor:pointer;', PINK = P + 'background:#F0457A;color:#FFFFFF', PLAIN = 'display:block;margin:0 auto;height:44px;padding:0 16px;border:0;background:transparent;color:#1C1714;font:600 15px Inter,system-ui,sans-serif;cursor:pointer', RED = PLAIN + ';color:#B42318', REDP = P + 'background:#B42318;color:#FFFFFF';
  function btn(act, text, look, id) { return '<button type="button" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + ' style="' + look + '">' + esc(text) + '</button>'; }
  function p(t) { return '<p style="margin:0;font-size:15px;line-height:1.45;text-align:center;text-wrap:balance;color:#3A2E28">' + t + '</p>'; }
  function many(n) { return n + (n === 1 ? ' round' : ' rounds'); }
  function points(r) { var t = 0; (r.holes || []).forEach(function (h) { if (h && h.score > 0) t += +h.score; }); return t || r.total || '–'; }
  function bar() { return '<div data-bar aria-hidden="true" style="position:relative;width:66.667%;height:6px;margin:2px auto 4px;border-radius:3px;overflow:hidden;background:#EDECEC"><div data-fill style="height:100%;border-radius:3px;background:#F0457A;transition:width .5s ease;width:0%"></div><div class="kacc-run"></div></div>'; }
  function inside() {
    var s = session() || {}, st = sync ? sync.status() : {}, who = '<strong style="color:#1C1714;overflow-wrap:anywhere">' + esc(s.email) + '</strong>';
    if (leaving) return ['Deleting your account', p(who) + p('<span data-count>This takes a moment …</span>') + bar()];
    if (leaveErr) return ['Not deleted yet', p('Your account couldn’t be deleted completely. keddie tries again as soon as you have signal.') + btn('leave', 'Try again', REDP) + btn('close', 'Close', PLAIN)];
    if (sure || goodbye(s)) return ['Delete your account?', p('This deletes ' + who + ' and all rounds and photos saved in it. It can’t be undone.') + p('Rounds and photos on this phone stay here.') + btn('leave', 'Delete account', REDP) + btn('close', goodbye(s) ? 'Not now' : 'Cancel', PLAIN)];
    if (ask && playing()) return ['Finish your round first', p('You have a round going. Save it, then you can log out.') + btn('play', 'Go to my round', PINK) + btn('close', 'Cancel', PLAIN)];
    if (ask) return ['Log out?', p('keddie then stays locked on this phone until you log in again. ' + (navigator.onLine === false ? '<strong style="color:#1C1714">You’re offline right now, and logging in needs signal.</strong>' : 'Logging in needs signal.')) + p(unsaved(st)) + btn('out', 'Log out', PINK) + btn('close', 'Cancel', PLAIN)];
    if (!st.ok) return ['Sync with your account?', p('keddie syncs your rounds, photos and all account information (profile, bags, settings) between this phone and your account ' + who + '. Anything new is added on both sides, nothing is saved twice.') + btn('yes', 'Sync now', PINK) + btn('close', 'Not now', PLAIN)];   // names everything (David, 2026-12-31)
    if (st.held) return ['Delete these rounds?', p(many(st.held.length) + (st.held.length === 1 ? ' is' : ' are') + ' gone from this phone but still in your account.') + btn('back', 'Bring them back', PINK) + btn('gone', 'Delete them from my account', RED)];
    var rv = sync.reviews()[0];
    if (rv) return ['Which one is right?', p(esc((rv.here.course || rv.here.club || 'This round') + ', ' + new Date(rv.here.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) + ' is different on this phone and in your account.') + btn('phone', 'This phone: ' + points(rv.here), PINK, rv.id) + btn('cloud', 'My account: ' + points(rv.there), P + 'background:#EDECEC;color:#1C1714', rv.id)];
    return ['', ''];
  }
  function unsaved(st) {
    var ph = pics ? pics.status() : { here: 0, saved: 0 }, n = (st.here || 0) - (st.ok ? st.saved : 0), m = Math.max(0, ph.here - (st.ok ? ph.saved : 0)), t = [n > 0 ? many(n) : '', m > 0 ? m + (m === 1 ? ' photo' : ' photos') : ''].filter(Boolean).join(' and ');
    return !t ? (st.here ? 'All your rounds are saved in your account.' : 'Your account keeps everything you saved.') : '<strong style="color:#1C1714">' + t + (n + m === 1 ? ' isn’t' : ' aren’t') + ' saved in your account yet.</strong> ' + (n + m === 1 ? 'It stays' : 'They stay') + ' on this phone until you’re back.';
  }
  // something to answer or to watch. Otherwise there is no sheet: Settings shows the account and has Log out and Delete account (David, 2026-12-29)
  function asks() { return sure || ask || waits(); }
  function waits() { var st = sync && sync.status(); return leaving || leaveErr || !!goodbye(session()) || !!st && (!st.ok || !!st.held || !!sync.reviews().length); }
  // for the account row in Settings: null = signed out, ask = a tap on the row has something to show (open). "keddie-account" tells the screen that the line changed
  function info() {
    var s = session(); if (!s) return null; var st = sync && sync.status(), ph = pics ? pics.status() : { here: 0, saved: 0 }, open = st ? st.here - st.saved : 0, left = ph.here - ph.saved;
    return { email: s.email, via: s.via, ask: waits(), line: leaving ? 'Deleting your account …' : goodbye(s) ? 'Not deleted yet' : !st ? '' : !st.ok ? 'Your rounds aren’t saved yet' : st.held || st.review.length ? 'Needs your answer' : running && !last.at && !st.here ? 'Looking for your rounds …' : open > 0 ? st.saved + ' of ' + many(st.here) + ' saved' : left > 0 ? ph.saved + ' of ' + ph.here + ' photos saved' : st.here ? (st.here === 1 ? 'Your round is saved' : 'All ' + many(st.here) + ' are saved') : 'New rounds are saved by themselves' };
  }
  var told = '';
  function tell() { var t = JSON.stringify(info()); if (t !== told) { told = t; window.dispatchEvent(new CustomEvent('keddie-account')); } }
  function paint() { tell(); if (!box) return; if (!asks()) { close(); return; } var x = inside(), b = box.querySelector('[data-body]'), html = x[0] + x[1]; if (html === b._html) return; b._html = html;
    b.innerHTML = '<h2 id="kacc-title" style="margin:0;text-align:center;font-size:20px;font-weight:700">' + x[0] + '</h2>' + x[1]; }
  function open() {
    if (!session()) { window.DCApp.go('SignIn'); return; } if (!sync && !leaving) start(); if (box) { paint(); return; } if (!asks()) { if (window.DCApp.activeName() !== 'Settings') window.DCApp.go('Settings'); return; }
    box = document.createElement('div'); box.setAttribute('data-account', ''); box.style.cssText = 'position:absolute;inset:0;z-index:4500;display:flex;flex-direction:column;justify-content:flex-end;font-family:Inter,system-ui,sans-serif;color:#1C1714';
    box.innerHTML = '<style>@keyframes kaccUp{from{transform:translateY(100%)}to{transform:none}}@keyframes kaccIn{from{opacity:0}to{opacity:1}}@keyframes kaccRun{from{transform:translateX(-100%)}to{transform:translateX(250%)}}.kacc-run{position:absolute;top:0;bottom:0;left:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.75),transparent);animation:kaccRun 1.2s linear infinite}[data-bar]:has([data-fill][style*="width: 0%"]) .kacc-run,[data-bar]:has([data-fill][style*="width:0%"]) .kacc-run{background:#F0457A;border-radius:3px}@media (prefers-reduced-motion:reduce){.kacc-run{animation:none;display:none}[data-fill]{transition:none!important}}</style><button type="button" data-act="close" aria-label="Close" style="flex:1;margin-bottom:-28px;border:0;padding:0;background:rgba(28,23,20,0.55);animation:kaccIn .25s ease-out"></button>'
      + '<div role="dialog" aria-modal="true" aria-labelledby="kacc-title" style="min-height:40%;box-sizing:border-box;background:#FFFFFF;border-radius:28px 28px 0 0;padding:8px 24px calc(20px + env(safe-area-inset-bottom, 14px));display:flex;flex-direction:column;gap:14px;animation:kaccUp .3s cubic-bezier(0.2,0.8,0.2,1)"><div data-grab style="margin:-8px -24px -14px;padding:8px 24px 24px;display:flex;justify-content:center;touch-action:none"><div aria-hidden="true" style="width:40px;height:5px;border-radius:3px;background:#DDDCDC"></div></div><div data-body style="display:flex;flex-direction:column;gap:14px"></div></div>';
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b) act(b.getAttribute('data-act'), b.getAttribute('data-id')); });
    var sheet = box.querySelector('[role=dialog]'), grab = box.querySelector('[data-grab]'), from = null, dy = 0;
    grab.addEventListener('pointerdown', function (e) { from = e.clientY; dy = 0; grab.setPointerCapture(e.pointerId); sheet.style.animation = 'none'; sheet.style.transition = 'none'; });
    grab.addEventListener('pointermove', function (e) { if (from == null) return; dy = Math.max(0, e.clientY - from); sheet.style.transform = 'translateY(' + dy + 'px)'; });
    ['pointerup', 'pointercancel'].forEach(function (t) { grab.addEventListener(t, function () { if (from == null) return; from = null; sheet.style.transition = 'transform .25s ease'; if (dy > 90) close(); else sheet.style.transform = ''; }); });
    document.getElementById('stage').appendChild(box); paint();
  }
  function close() { sure = false; ask = false; tell(); if (!box) return; var b = box, s = b.querySelector('[role=dialog]'); box = null; b.style.pointerEvents = 'none'; b.removeAttribute('data-account'); b.setAttribute('aria-hidden', 'true'); b.querySelector('h2').removeAttribute('id');   // the next question can come up while this one still slides out
    s.style.animation = 'none'; s.style.transition = 'transform .25s ease'; b.firstElementChild.nextElementSibling.style.cssText += ';transition:opacity .25s;opacity:0'; requestAnimationFrame(function () { s.style.transform = 'translateY(100%)'; }); setTimeout(function () { b.remove(); }, 260); }
  function act(a, id) {
    if (a === 'close') close();
    else if (a === 'leave') leave();
    else if (a === 'out') logOut();
    else if (a === 'play') { close(); window.DCApp.go('Play'); }
    else if (a === 'yes') { sync.approve(); sync.noticed(); first = true; toast('Syncing ' + many(sync.status().here) + ' …', 'tip'); paint(); run(); }
    else if (a === 'back' || a === 'gone') { sync.release(a === 'gone'); picsFrom = 0; paint(); run(); }
    else if (a === 'phone' || a === 'cloud') { sync.choose(id, a); redraw(); paint(); run(); }
  }
  // look and place of the app's toasts (list-toast-rules): top, over the header title
  function toast(text, kind) {
    document.querySelectorAll('[data-account-toast]').forEach(function (e) { e.remove(); });
    var c = kind === 'tip' ? ['#141815', '#FFFFFF', 'M12 11v6M12 7v.5'] : kind === 'bad' ? ['#B42318', '#FFFFFF', 'M12 7v6M12 16.5v.5'] : kind === 'warn' ? ['#F2B705', '#1C1714', 'M12 7v6M12 16.5v.5'] : ['#1F6F4A', '#FFFFFF', 'M7 12.5l3.2 3.2L17 9'], t = document.createElement('div');
    t.setAttribute('role', 'status'); t.setAttribute('data-account-toast', ''); t.style.cssText = 'position:absolute;left:20px;right:20px;top:63px;z-index:4600;display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:14px;font:600 14px/1.35 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(28,23,20,0.28);transform:translateY(-140px);transition:transform .4s cubic-bezier(0.2,0.8,0.2,1);background:' + c[0] + ';color:' + c[1];
    t.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="' + c[2] + '"></path></svg><span>' + esc(text) + '</span>';
    document.getElementById('stage').appendChild(t); requestAnimationFrame(function () { requestAnimationFrame(function () { t.style.transform = 'none'; }); });
    setTimeout(function () { t.style.transform = 'translateY(-140px)'; setTimeout(function () { t.remove(); }, 400); }, kind ? 3400 : 2400);
  }

  // ---------------------------------------------------------------- the Sign in screen
  // Its buttons are stand-ins on the canvas. They are caught here before the screen sees the tap. Email is the screen's own (keddieAccount.email)
  window.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-screen="SignIn"] a, [data-screen="SignIn"] button'); if (!b) return;
    var n = b.getAttribute('aria-label') || b.textContent.trim(), who = n === 'Continue with Apple' ? 'apple' : n === 'Continue with Google' ? 'google' : '';
    if (!who) return; e.preventDefault(); e.stopImmediatePropagation(); signIn(who);
  }, true);
  if (!own) { var css = document.createElement('style'); css.textContent = '[data-screen="SignIn"] a[aria-label="Continue with Apple"]{display:none!important}'; document.head.appendChild(css); }

  // after Log out: no way past the Sign in screen
  var shutCss = document.createElement('style'); shutCss.textContent = ':root[data-k-locked] [data-screen="SignIn"] :is(a[href="Main.dc.html"]:not([aria-label]),a[aria-label="Back to settings"]),:root[data-k-locked] :is(#dcdbg,#dcrt,#dcfx,.dcgo){display:none!important}'; document.head.appendChild(shutCss);

  // the test tools lie above everything and covered the sheet's buttons (David's test 27a, 2026-12-28)
  var hide = document.createElement('style'); hide.textContent = 'body:has([data-account]) :is(#dcdbg,#dcrt,#dcfx,.dcgo){display:none!important}'; document.head.appendChild(hide);

  window.keddieAccount = { open: open, signOut: signOut, askDelete: function () { if (!session()) return; ask = false; sure = true; open(); }, locked: locked, nameNow: nameNow, nameDone: nameDone, naming: naming, arriving: function () { return !!holding; }, lastVia: function () { return locked() ? (read(LOCK) || {}).how || '' : ''; }, info: info, skip: skip, email: { send: sendCode, enter: enterCode, pending: pending, forget: function () { localStorage.removeItem(MAIL); } }, signedIn: function () { return !!session(); }, run: run, lookNow: lookNow, pace: pace, clearAll: clearAll, toast: toast,
    // for friends.js: who is signed in (null while the account is being deleted), whether the account's own data is here already, and calls to the server
    user: function () { var s = session(); return s && !goodbye(s) ? s.user : null; }, settled: function () { return !!sync && sync.status().ok && !!last.at; },
    // for people.js: may rounds be written into the open screen now, and: they were, so redraw and save
    calm: calm, wrote: function (quiet) { if (sync) { sync.noticed(); soon(1500); } if (!quiet) redraw(); },
    rpc: async function (name, args) { var r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) }), j = null; try { j = JSON.parse(await r.text()); } catch (e) {} if (!r.ok) throw Object.assign(new Error((j && j.message) || 'http ' + r.status), { status: r.status }); return j; },
    file: async function (path) { var r = await fetch(URL_ + '/storage/v1/object/authenticated/photos/' + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + await token() } }); if (!r.ok) throw new Error('http ' + r.status); return r.blob(); },
    line: function () { var st = sync && sync.status(); return 'account=' + (!st ? 'off' : (st.ok ? st.saved + '/' + st.here : 'asked') + (st.held ? ' held=' + st.held.length : '') + (st.review.length ? ' review=' + st.review.length : '') + (last.error ? ' err=' + last.error : '') + picsLine() + waysLine()) + (why ? ' signin=' + why : ''); } };
  function waysLine() { var s = ways && ways.status(); return s && (s.saved || s.bad || waysErr) ? ' tracks=' + s.saved + (s.bad ? ' bad=' + s.bad + '(' + s.why + ')' : '') + (waysErr ? ' err=' + waysErr : '') : ''; }
  // the raw points of one round, for screens: a promise of the text or null. Only the player's own rounds
  window.keddieCloudTracks = { get: function (id) { if (ways) return ways.get(String(id)); var p = window.keddieTracksCloud && window.keddieTracksCloud.phone(); return p ? p.read(String(id)) : Promise.resolve(null); } };
  function picsLine() { var s = pics && pics.status(); return s ? ' photos=' + s.saved + '/' + s.here + (s.bad ? ' bad=' + s.bad : '') + (picsErr ? ' err=' + picsErr : '') : ''; }
  comingBack(); if (session()) ready(goodbye(session()) ? leave : start);
})();
