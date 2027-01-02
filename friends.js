/* Keddie friends: other players, follow requests and their newest rounds, for the screens (window.keddieFriends). Server side and rules: cloud/006_friends.sql.
   What came last is kept on this phone, so screens can read it at once and without signal. It belongs to the signed-in account and goes with the sign-out.
   Answers of the player show at once. If the server can't be reached, they are taken back and the promise fails.

     list()            { requests, followers, following, asked: [id], back: [{ id, at }], news: [{ id, kind: 'yes', who, at }] }, or null = signed out
     person(id)        { id, handle, name, home (course id), hcp, photo, at }. home and hcp are missing if the player hides them
     feed()            the newest signed rounds of the players you follow, shaped like the own rounds, plus player and friend: true
     follow(id, person) true = asked, null = no username yet; unfollow(id), answer(id, yes). Failures show their own message
     stamp()           a number that changes with every change
     search(text)      promise of [person + follow: 'none' | 'asked' | 'following', group: 'friend' | 'club' | 'other'], in the order to show. Fails with too_many_searches after 200 in an hour
     page(id)          promise of a player's page as the server hands it out (see_player), or null
     username()        { state: 'none' | 'wait' | 'ok' | 'taken' | 'form', handle }: whether others can find you. 'mine' of check() is also a name the player had in the last 90 days
     check(handle)     promise of 'free' | 'mine' | 'taken' | 'form' | 'limit' (free, but the player has no change left right now)
     changes()         promise of { handle, left: changes left (0 to 2), again: when the next one is possible, only with left 0 }, or null without a username (010_usernames.sql)
     face(id)          address of the profile picture or ''. The event comes once it is loaded
     picture(file)     the same for the photo of a search result or page
     invite()          this player's link ('' without a username), share() opens the phone's share sheet with it or copies it
     invited()         the username of the player whose link opened keddie, until their page was shown
     refresh()         looks for news now (at most every 10 s, with true always)
   Event "keddie-friends" on window = something changed. */
(function (root) {
  var MEM = 'keddie.friends', DATA = 'mycaddie.data', LISTS = ['requests', 'followers', 'following', 'asked'], DAY = 864e5;
  function called(p) { return Object.assign({}, p, { name: (p.name || '').trim() || '@' + p.handle }); }
  // a card as see_card() hands it out -> a round as the screens know it
  function toRound(c) {
    var r = { id: 'f' + c.id, friend: true, date: c.day, teeTime: '', complete: true, player: called(c.player || {}) };
    Object.assign(r, c.course || {});
    ['name', 'start', 'from', 'par', 'pars', 'total', 'kind', 'scoring', 'hcp', 'tee', 'route'].forEach(function (k) { if (c[k] != null) r[k] = c[k]; });
    r.holes = c.holes || []; r.guests = (c.partners || []).map(function (p) { return p ? called(p).name : 'Guest'; }); return r;
  }
  // o: ls, user, rpc(name, args), now(), changed(), limit(answer) = no change of the username left, the old one is back
  function Friends(o) {
    var ls = o.ls, now = o.now || Date.now, self = this, busy = null, quick = false, turn = 0, tried = 0;
    function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
    function mem() { var m = read(MEM); return m && m.user === o.user ? m : { user: o.user, at: 0, people: {}, lists: { requests: [], followers: [], following: [], asked: [] }, feed: [], me: null }; }
    function keep(m) { var v = JSON.stringify(m); if (ls.getItem(MEM) === v) return; ls.setItem(MEM, v); if (o.changed) o.changed(); }
    function take(m, x) { m.people = {}; LISTS.forEach(function (k) { m.lists[k] = (x[k] || []).filter(Boolean).map(function (p) { m.people[p.id] = Object.assign({}, m.people[p.id], called(p), k === 'followers' ? { since: p.at } : k === 'following' ? { yes: p.at } : {}); return p.id; }); }); }

    // the username others find: sent whenever it differs from what the account has
    function mine() { var p = (read(DATA) || {}).profile || {}; return { handle: String(p.handle || '').trim(), name: String(p.name || [p.firstName, p.lastName].filter(Boolean).join(' ')).trim() }; }
    async function sayName() {
      var me = mine(), m = mem(), tag = me.handle + '\n' + me.name; if (!me.handle || (o.ready && !o.ready())) return;
      if (m.me && m.me.tag === tag && (m.me.state !== 'taken' || now() - m.me.at < DAY)) return;
      var a = await o.rpc('set_me', { handle: me.handle, name: me.name }); m = mem(); 
      // no change left: the username from before comes back into the profile, or this phone would show a name nobody else knows
      if (a.why === 'limit' && a.handle) { var d = read(DATA); if (d && d.profile && mine().handle === me.handle) { d.profile.handle = a.handle; ls.setItem(DATA, JSON.stringify(d)); } m.me = { tag: a.handle + '\n' + me.name, state: 'ok', at: now(), old: a.handle, code: m.me && m.me.code }; keep(m); if (o.limit) o.limit(a); return; }
      m.me = { tag: tag, state: a.ok ? 'ok' : a.why, at: now(), old: a.ok ? a.handle : m.me && m.me.old, code: a.code || m.me && m.me.code }; keep(m);
    }
    // the code of the invite link, once: players from before 010 have a username but no code on the phone yet
    async function getCode() { var m = mem(); if (!m.me || m.me.state !== 'ok' || m.me.code) return; var x = await o.rpc('my_handle', {}); m = mem(); if (x && x.code && m.me) { m.me.code = x.code; keep(m); } }
    this.code = function () { var m = mem(); return m.me && m.me.code || ''; };
    this.changes = function () { return o.rpc('my_handle', {}).then(function (x) { return x && { handle: x.handle, left: x.left, again: x.again || null }; }); };
    this.inviter = function (handle, code) { return o.rpc('open_invite', { handle: handle, code: code || null }).then(function (p) { return p && called(p); }); };
    this.username = function () { var me = mine(), m = mem(); return { handle: me.handle, state: !me.handle ? 'none' : m.me && m.me.tag === me.handle + '\n' + me.name ? m.me.state : 'wait' }; };
    this.check = function (h) { return o.rpc('check_handle', { handle: h }); };

    // only who follows whom, for the quick checks. The rounds (they are big) come along only when the players I follow have changed
    this.glance = function () {
      if (busy) return busy; var t = turn; quick = true;
      busy = (async function () {
        var was = mem().lists.following.slice().sort().join(), x = await o.rpc('my_follows', {}), f = (x.following || []).filter(Boolean).map(function (p) { return p.id; }).sort().join() === was ? null : await o.rpc('friends_rounds', {});
        if (t !== turn) return; var m = mem(); take(m, x); if (f) m.feed = f.filter(Boolean).map(toRound); keep(m);
      })().finally(function () { busy = null; quick = false; if (t !== turn) { tried = 0; self.refresh().catch(function () {}); } }); return busy;
    };
    this.refresh = function (force) {
      if (busy) { var again = function () { return self.refresh(force); }; return quick ? busy.then(again, again) : busy; } if (!force && now() - tried < 10000) return Promise.resolve(); tried = now(); var t = turn;
      busy = (async function () {
        await sayName(); await getCode().catch(function () {}); var x = await o.rpc('my_follows', {}), f = await o.rpc('friends_rounds', {});
        if (t !== turn) return; var m = mem(); take(m, x); m.feed = (f || []).filter(Boolean).map(toRound); m.at = now(); keep(m);
      })().finally(function () { busy = null; if (t !== turn) { tried = 0; self.refresh().catch(function () {}); } }); return busy;
    };
    // the player's own taps: shown at once, then sent. An answer from the server that is older than the tap is thrown away (turn)
    async function tap(change, name, args) {
      var m = mem(), before = JSON.stringify(m.lists); change(m.lists, m); keep(m); turn++;
      try { await o.rpc(name, args); } catch (e) { m = mem(); m.lists = JSON.parse(before); keep(m); throw e; }
      finally { turn++; tried = 0; } self.refresh().catch(function () {});
    }
    function out(l, id) { var i = l.indexOf(id); if (i >= 0) l.splice(i, 1); }
    this.follow = function (id, person) { return tap(function (l, m) { if (person) m.people[id] = Object.assign({}, m.people[id], called(person)); if (l.asked.indexOf(id) < 0 && l.following.indexOf(id) < 0) l.asked.push(id); }, 'follow', { player: id }); };
    this.unfollow = function (id) { return tap(function (l, m) { out(l.asked, id); out(l.following, id); m.feed = m.feed.filter(function (r) { return r.player.id !== id; }); }, 'unfollow', { player: id }); };
    this.answer = function (id, yes) { return tap(function (l, m) { out(l.requests, id); out(l.followers, id); if (yes) { l.followers.unshift(id); m.people[id] = Object.assign({}, m.people[id], { since: new Date(now()).toISOString() }); } }, 'answer_follow', { follower: id, yes: !!yes }); };

    // somebody I just blocked: gone at once, the server has done the same
    this.gone = function (id) { var m = mem(); LISTS.forEach(function (k) { out(m.lists[k], id); }); m.feed = m.feed.filter(function (r) { return r.player.id !== id; }); turn++; tried = 0; keep(m); };

    this.list = function () { var m = mem(), l = m.lists, P = m.people, age = function (at) { return now() - Date.parse(at || 0); };
      return { requests: l.requests.slice(), followers: l.followers.slice(), following: l.following.slice(), asked: l.asked.slice(),
        back: l.followers.filter(function (id) { return age(P[id] && P[id].since) < 14 * DAY; }).map(function (id) { return { id: id, at: Date.parse(P[id].since) }; }),
        news: l.following.filter(function (id) { return age(P[id] && P[id].yes) < 30 * DAY; }).map(function (id) { return { id: 'y' + id + P[id].yes, kind: 'yes', who: id, at: Date.parse(P[id].yes) }; }).sort(function (a, b) { return b.at - a.at; }) }; };
    this.person = function (id) { return mem().people[id] || null; };
    this.feed = function () { return mem().feed; };
    this.fresh = function () { return mem().at; };
    this.search = async function (text) { return (await o.rpc('find_players', { words: text }) || []).map(called); };
    this.page = async function (id) { var p = await o.rpc('see_player', { player: id }); return p && called(p); };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { Friends: Friends, toRound: toRound }; return; }

  // ---- in the app: follows the sign-in of account.js ----
  // INVITE LINK: https://keddie.app/@<username>?p=<code>. The code says who it is, also after a change of the username (010); links without it go by the name. It opens the iPhone app, or (_build/links-worker) the web app with ?add=<username>&p=<code>. Kept until its player's page was shown, through signing in too (that reloads the page). Links sent before 2026-12-31 carry ?add= themselves
  var HOME = 'https://keddie.app/@', INV = 'keddie.invite', WANT = 'keddie.wants', MONTH = 30 * 864e5;
  function kept(k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); if (v && Date.now() - v.at < MONTH) return v; } catch (e) {} localStorage.removeItem(k); return null; }
  function came(h, p) { h = String(h || '').toLowerCase().replace(/^@/, ''); if (!/^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$/.test(h)) return false; localStorage.setItem(INV, JSON.stringify({ handle: h, code: /^[0-9a-f]{12}$/.test(p || '') ? p : '', at: Date.now() })); return true; }
  (function () { var q = new URLSearchParams(location.search), h = q.get('add'); if (!h) return; history.replaceState(null, '', location.pathname + location.hash); if (came(h, q.get('p')) && !root.keddieAccount.user() && root.DC_APP) root.DC_APP.start = 'SignIn'; })();
  // iPhone app: iOS hands over links to keddie.app/@username (KeddieLink.swift), also while the app is open. knock = signed out, so Sign in has to show
  var knock = false, next = 0; (function () { var C = root.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieLink') && C.Plugins && C.Plugins.KeddieLink; if (!own) return;
    function take() { own.take().then(function (x) { var m = /^https:\/\/keddie\.app\/(?:@|%40)([^\/?#]+)[^?#]*(?:\?([^#]*))?/i.exec(x && x.url || ''); if (m && came(m[1], new URLSearchParams(m[2] || '').get('p'))) { knock = true; next = 0; } }, function () {}); } own.addListener('link', take); take(); })();
  // sample people of older versions
  ['mycaddie.social', 'mycaddie.samplePeople'].forEach(function (k) { localStorage.removeItem(k); });
  var A = root.keddieAccount, F = null, user = null, faces = {}, SOON = 12e4;
  var stamp = 1; function tell() { stamp++; root.dispatchEvent(new CustomEvent('keddie-friends')); }
  function follow_() {
    var u = A.user(); if (u === user) return; user = u; Object.keys(faces).forEach(function (k) { if (faces[k]) URL.revokeObjectURL(faces[k]); }); faces = {};
    if (!u) { F = null; localStorage.removeItem(MEM); localStorage.removeItem(WANT); tell(); return; }
    F = new Friends({ ls: localStorage, user: u, rpc: A.rpc, ready: A.settled, changed: tell, limit: function (a) { A.toast('You can change your username again on ' + new Date(a.again).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + '. It’s @' + a.handle + ' again', 'warn'); } }); tell(); look();
  }
  function look(force) { if (F && !document.hidden) { glanced = Date.now(); F.refresh(force === true).catch(function () {}); } }
  var glanced = 0; function glance() { var p = A.pace(); if (!F || document.hidden || p >= SOON || Date.now() - glanced < p || !A.settled() || F.username().state !== 'ok') return; glanced = Date.now(); F.glance().catch(function () {}); }
  var none = function () { return Promise.reject(new Error('signed out')); }, api = { refresh: function (force) { look(force); }, list: function () { return F && F.list(); }, person: function (id) { return F && F.person(id); }, feed: function () { return F ? F.feed() : []; }, username: function () { return F ? F.username() : { state: 'none', handle: '' }; },
    face: function (id) { var p = F && F.person(id); return p && p.photo ? api.picture(p.photo) : ''; },
    // any picture address from a search result or a page
    picture: function (file) { if (!F || !file) return ''; if (faces[file] === undefined) { faces[file] = ''; var mine = F; A.file(file).then(function (b) { if (F !== mine) return; faces[file] = URL.createObjectURL(b); tell(); }, function () { setTimeout(function () { if (!faces[file]) delete faces[file]; }, 60000); }); } return faces[file]; } };
  // the player's own taps. A failure shows as a message here, the lists are back to what they were; follow answers at once: true = asked, null = not possible yet
  function failed(e) { var m = String(e && e.message || ''); console.warn('friends', e); A.toast(navigator.onLine === false || e instanceof TypeError ? 'No connection. Try again when you have signal' : /profile_first/.test(m) ? 'Choose a username first, under You' : /too_many/.test(m) ? 'Too many open requests. Wait for some answers first' : 'That didn’t work. Please try again', /profile_first|too_many/.test(m) ? 'warn' : 'bad'); }
  api.stamp = function () { return stamp; }; api.round = toRound; api.gone = function (id) { if (F) F.gone(id); };
  api.follow = function (id, person) { if (!F) return null; if (F.username().state !== 'ok') { if (F.username().state === 'wait') look(); else { localStorage.setItem(WANT, JSON.stringify({ id: id, person: person || F.person(id), at: Date.now() })); failed(new Error('profile_first')); sessionStorage.setItem('mycaddie.profileTab', 'profile'); root.DCApp.go('Profile'); return null; } } F.follow(id, person).catch(failed); return true; };
  api.unfollow = function (id) { localStorage.removeItem(WANT); if (F) F.unfollow(id).catch(failed); }; api.answer = function (id, yes) { if (F) F.answer(id, yes).catch(failed); };
  ['search', 'page', 'check', 'changes'].forEach(function (k) { api[k] = function () { return F ? F[k].apply(F, arguments) : none(); }; });
  api.invite = function () { var u = F && F.username(); return u && u.state === 'ok' ? HOME + u.handle.replace(/^@/, '').toLowerCase() + (F.code() ? '?p=' + F.code() : '') : ''; };
  api.share = function () { var l = api.invite(); if (!l) return; var text = 'Follow my golf rounds on keddie: ' + l; function copy() { navigator.clipboard.writeText(text).then(function () { A.toast('Link copied'); }, function () { A.toast('That didn’t work. Please try again', 'bad'); }); }
    if (!navigator.share) { copy(); return; } navigator.share({ text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); }); };
  api.invited = function () { var v = kept(INV); return v ? v.handle : ''; };
  // Shows the page of whoever sent the link: once signed in, never over a round, a sheet or somebody typing. Without signal it waits
  var asking = false;
  function openInvite() {
    if (knock && root.DCApp && root.DCApp.activeName && root.DCApp.activeName() && !/^(RoundHole|StartRound)$/.test(root.DCApp.activeName())) { knock = false; if (!F && root.DCApp.activeName() !== 'SignIn') root.DCApp.go('SignIn'); }
    var v = F && kept(INV), at = root.DCApp && root.DCApp.activeName && root.DCApp.activeName(), el = document.activeElement; if (!v || asking || A.naming() || Date.now() < next || !at || /^(SignIn|CreateAccount|RoundHole|StartRound)$/.test(at) || document.querySelector('[data-account] [role=dialog]') || (el && el.tagName === 'INPUT')) return;
    asking = true; var mine = F; F.inviter(v.handle, v.code).then(function (p) { if (F !== mine) return; localStorage.removeItem(INV); if (p && p.me) { A.toast('This is your own invite link', 'tip'); return; } if (!p) { A.toast('This invite link no longer works. Ask your friend for a new one', 'warn'); return; }
      localStorage.setItem('mycaddie.ppFrom', 'Main.dc.html'); localStorage.setItem('mycaddie.viewProfile', JSON.stringify({ pid: p.id, real: true, name: p.name, handle: p.name === '@' + p.handle ? '' : p.handle, photo: p.photo || '', homeId: p.home || '' })); root.DCApp.go('PublicProfile'); }, function () { next = Date.now() + 10000; }).finally(function () { asking = false; });
  }
  // tapped Follow before there was a username: asked as soon as there is one
  function openWish() { var w = F && F.username().state === 'ok' && kept(WANT); if (!w) return; localStorage.removeItem(WANT); F.follow(w.id, w.person).then(function () { A.toast('Request sent to ' + ((w.person || {}).name || 'your friend')); }, failed); }
  root.keddieFriends = api;
  root.addEventListener('keddie-account', follow_); root.addEventListener('online', look);
  document.addEventListener('visibilitychange', look); setInterval(look, SOON); setInterval(glance, 1000); follow_();
  // a new or changed username goes out as soon as nobody is typing in it any more
  setInterval(function () { var a = document.activeElement; if (F && F.username().state === 'wait' && A.settled() && !(a && a.tagName === 'INPUT')) look(); openWish(); }, 3000); setInterval(openInvite, 700);
})(typeof window === 'undefined' ? globalThis : window);
