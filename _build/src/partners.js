/* Keddie playing partners who are on keddie (window.keddiePartners). Server side and rules: cloud/008_partners.sql. Partners by link stay with cards.js.
   SCORER. Nothing to call for putting somebody in: a partner in a round with a userId, { name, userId, card: { holes } }, is sent by itself once the round is saved online: the NAME only.
   Their scores never go without a tap (David, 2 January 2027): the Send button writes handed (ms) into the partner's entry, and then they go as soon as every hole has one, whether the round is signed or not. Corrections follow by themselves
   until the partner has answered. Taken out of the round = taken out there too.
     sent(round, userId)    true = their scores are on the server, also those that went out by themselves before this rule. handed without sent() = waits for signal
     takeBack(round, userId) promise: the scores leave the server and the partner's Notifications, the partner stays in the round, sent() is false. Only a tap with a later handed sends again. Fails with 'saved' (they have the card already), 'offline' or 'failed'; shows no message itself
     state(round, userId)   'card' = their card can be opened · 'in' = they confirmed · 'waiting' = no answer. A no and a block look the same as no answer, so the screens must not promise more · '' = not sent yet. In a round somebody else kept for the player, everyone who played is a partner too (014, 015), and always 'card'. Entries that came that way have "theirs"; one with theirs and no userId is a typed name, with nothing to send
     card(round, partner)   promise of the partner's card of this round, shaped like a friend's round in keddieFriends.feed(), or null = nothing to open. Fails without signal. Takes partners by link too
   PLAYER, for Notifications.
     news()                 [{ id, kind, who, at, day, course: { course, courseId, club, layout }, card: { total, par, holes: [score per hole], and as far as the scorer's round has them pars, start, from } or null, own: id of the player's own round or '', again: taken back and sent again, how many times (missing = never) }], newest first. Belongs into the key of what was seen: id + kind + (again || '')
                            kind 'ask' = put into a round by somebody who isn't a friend (yes / no) · 'card' = their scores are there (add / no) · 'same' = the player has a round of that day already (same / no)
     answer(id, what)       'yes' | 'no' | 'add' | 'same'. The item goes at once; promise of the id of the player's round ('' for yes and no). After 'add' it is on the phone when the promise comes back. Failures show their own message, and the item comes back
   BLOCKING. Works in both directions, the other player isn't told. A blocked player's page is null, like one that isn't there.
     block(id), unblock(id) promises; failures show their own message. blocks() promise of [person + at]
     refresh()              looks for news now
   Searching players: keddieFriends.search(text), each with group 'friend' | 'club' | 'other', already in this order. From three letters on. It fails with too_many_searches after 200 searches in an hour.
   Event "keddie-partners" on window = something changed. */
(function (root) {
  var MEM = 'keddie.partners', DATA = 'mycaddie.data', CLOUD = 'keddie.cloud', HOUR = 36e5;
  // the scores of a partner as the start of their card, or null as long as a hole is missing. Nothing about the scorer
  // The round as the card is about it. "complete" means signed, and that may take days. Before that a round of 18 may hold one played nine only: signing cuts it to that nine, here it is read as if it
  // were cut (liveNine() in My Round). A round keeps the pars of all 18 holes; a card of nine holes gets its own nine, because the page behind a link counts from its first hole
  function playedOf(r) {
    var H = r.holes || [], n = [0, 9].map(function (k) { return H.slice(k, k + 9).filter(function (x) { return x && x.score != null; }).length; }), nine = r.complete || !r.live || H.length !== 18 ? -1 : n[0] === 9 && !n[1] ? 0 : n[1] === 9 && !n[0] ? 9 : -1, c = Object.assign({}, r);
    if (nine >= 0) { H = c.holes = H.slice(nine, nine + 9); c.start = nine; delete c.from; }
    if (Array.isArray(c.pars) && c.pars.length === 18 && H.length === 9) c.pars = c.pars.slice(c.start || 0, (c.start || 0) + 9);
    if (Array.isArray(c.pars) && H.length && c.pars.length === H.length && c.pars.every(function (x) { return x > 0; })) c.par = c.pars.reduce(function (a, b) { return a + b; }, 0);
    return c;
  }
  function scoresOf(r, p) {
    r = playedOf(r); var h = p.card && p.card.holes, n = (r.holes || []).length; if (!h || !n || h.length !== n || h.some(function (s) { return s == null; })) return null;
    var t = p.card.putts || [], u = p.card.pick || [], d = { holes: h.map(function (s, i) { var x = { score: s, saved: true }; if (typeof t[i] === 'number') x.putts = t[i]; if (u[i]) x.pickup = true; return x; }), total: h.reduce(function (a, s) { return a + s; }, 0) };
    ['start', 'from', 'par', 'pars', 'kind'].forEach(function (k) { if (r[k] != null) d[k] = r[k]; }); return d;
  }
  // o: ls, user, rpc(name, args), now(), changed(), ready() = signed in, synced, with a username
  function Partners(o) {
    var ls = o.ls, now = o.now || Date.now, self = this, busy = null, turn = 0;
    function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
    function mem() { var m = read(MEM); return m && m.user === o.user ? m : { user: o.user, sent: {}, wait: {}, states: {}, news: [], backs: {} }; }   // backs: the handed that was taken back, per partner
    function keep(m) { var v = JSON.stringify(m); if (ls.getItem(MEM) === v) return; ls.setItem(MEM, v); if (o.changed) o.changed(); }
    function base(id) { var m = read(CLOUD), b = m && m.user === o.user && (m.rounds || {})[id]; return b && b.rev ? b : null; }
    function rounds() { return ((read(DATA) || {}).rounds || []).filter(Boolean); }
    function localId(card) { var m = read(CLOUD), r = m && m.user === o.user && m.rounds || {}; return Object.keys(r).find(function (id) { return r[id].card === card; }) || ''; }

    function out(tag) { return !!tag && tag !== 'name'; }   // what was sent last had scores
    // what the server should know: one entry per partner. here = the server's ids of all rounds on this phone
    function wanted() {
      var w = {}, here = {}, m = mem(); rounds().forEach(function (r) { var b = base(r.id); if (!b || !b.mine) return; here[b.round] = 1;
        (r.partners || []).forEach(function (p) { if (!p || !p.userId || p.userId === o.user) return; var k = b.round + ' ' + p.userId, s = p.handed > ((m.backs || {})[k] || 0) || out(m.sent[k]) ? scoresOf(r, p) : null; w[b.round + ' ' + p.userId] = { round: b.round, player: p.userId, scores: s, tag: s ? JSON.stringify(s) : 'name' }; }); });
      return { list: w, here: here };
    }
    function same(was, tag) { return was === tag || (tag === 'name' && out(was)); }   // a hole opened again: the server keeps the scores it has until they are complete again
    async function send() {
      var w = wanted(), m = mem(), k, a;
      for (k of Object.keys(w.list)) {
        var x = w.list[k]; if (same(m.sent[k], x.tag) || m.wait[k] > now()) continue;
        try { a = await o.rpc('put_partner', { round: x.round, player: x.player, scores: x.scores }); m = mem(); m.sent[k] = x.tag; delete m.wait[k]; m.states[k] = a; keep(m); }
        catch (e) { if (!/no_such_player|not_your_round|too_many/.test(e.message)) throw e; m = mem(); m.wait[k] = now() + (/too_many/.test(e.message) ? HOUR : 24 * HOUR); keep(m); }
      }
      // taken out here. Only what this phone had sent or seen itself, so a phone that is behind never takes out somebody new
      for (k of Object.keys(m.sent)) { if (w.list[k]) continue; var id = k.split(' '); if (w.here[id[0]]) await o.rpc('drop_partner', { round: id[0], player: id[1] }); m = mem(); delete m.sent[k]; delete m.states[k]; keep(m); }
    }
    function scoresDue() { var w = wanted().list, m = mem(); return Object.keys(w).some(function (k) { return w[k].scores && m.sent[k] !== w[k].tag && !(m.wait[k] > now()); }); }
    function learn(list) { var m = mem(), was = m.backs || {}; m.states = {}; m.backs = {}; (list || []).forEach(function (x) { var k = x.round + ' ' + x.player; m.states[k] = { state: x.state, card: x.card }; var b = Math.max(x.back == null ? -1 : x.back, was[k] == null ? -1 : was[k]); if (b < 0) return; m.backs[k] = b; if (b !== was[k] && out(m.sent[k])) m.sent[k] = 'name'; }); keep(m); }
    this.takeBack = async function (id, user) {
      if (busy) await busy.catch(function () {}); var b = base(id), r = rounds().find(function (x) { return String(x.id) === String(id); }), p = r && (r.partners || []).find(function (x) { return x && x.userId === user; }), k, a, m, h = p && p.handed || 0; if (!b) return;   // the round isn't online: nothing can be out
      try { a = await o.rpc('take_back_partner', { round: b.round, player: user, handed: h }); } catch (e) {
        if (!(e instanceof TypeError)) throw new Error('failed'); k = b.round + ' ' + user; m = mem(); if (out(m.sent[k])) throw new Error('offline');
        // tapped, but never sent from here: undone at once. Another phone may have sent it, so the server hears it later
        m.undo = m.undo || {}; m.undo[k] = h; m.backs = m.backs || {}; m.backs[k] = Math.max(h, m.backs[k] || 0); keep(m); return;
      }
      if (!a) { await self.run().catch(function () {}); throw new Error('saved'); }
      k = b.round + ' ' + user; m = mem(); m.backs = m.backs || {}; m.backs[k] = Math.max(h, m.backs[k] || 0); if (m.sent[k]) m.sent[k] = 'name'; keep(m);
    };
    this.pending = function () { var w = wanted().list, m = mem(); return Object.keys(w).some(function (k) { return !same(m.sent[k], w[k].tag) && !(m.wait[k] > now()); }) || Object.keys(m.sent).some(function (k) { return !w[k]; }) || Object.keys(m.undo || {}).length > 0; };
    this.run = function () {
      if (busy) return busy; if (!o.ready()) return Promise.resolve();
      busy = (async function () {
        for (var k of Object.keys(mem().undo || {})) { var u = k.split(' '), v = mem(); await o.rpc('take_back_partner', { round: u[0], player: u[1], handed: v.undo[k] }); v = mem(); delete v.undo[k]; keep(v); }
        if (scoresDue()) learn(await o.rpc('my_partners', {}));   // taken back on another phone meanwhile?
        await send(); var t = turn, s = await o.rpc('my_partners', {}), n = await o.rpc('partner_news', {}); learn(s); if (t === turn) { var m = mem(); m.news = n || []; keep(m); }
      })().finally(function () { busy = null; }); return busy;
    };
    this.state = function (id, user) { var b = base(id), s = b && mem().states[b.round + ' ' + user]; return s ? s.state : ''; };
    this.sent = function (id, user) { var b = base(id); return !!b && out(mem().sent[b.round + ' ' + user]); };
    this.cardId = function (id, user) { var b = base(id), s = b && mem().states[b.round + ' ' + user]; return s && s.card || ''; };
    this.news = function () { return mem().news.map(function (x) { return Object.assign({}, x, { card: x.card || null, own: x.own ? localId(x.own) : '', who: Object.assign({}, x.who, { name: (x.who.name || '').trim() || '@' + x.who.handle }) }); }); };
    // an answer the server gave before the tap is thrown away (turn)
    this.answer = async function (id, what) {
      var m = mem(), x = m.news.find(function (n) { return n.id === id; }), a; m.news = m.news.filter(function (n) { return n.id !== id; }); turn++; keep(m);
      try { a = await o.rpc('answer_partner', { ask: id, answer: what }); } catch (e) { turn++; m = mem(); if (x && !/no_such_round|already_in_round/.test(e.message) && !m.news.some(function (n) { return n.id === id; })) { m.news.unshift(x); m.news.sort(function (p, q) { return p.at < q.at ? 1 : -1; }); keep(m); } throw e; }
      turn++; return a && a.card || '';
    };
    this.localId = localId;
    this.forget = function (player) { var m = mem(); m.news = m.news.filter(function (x) { return x.who.id !== player; }); turn++; keep(m); };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { Partners: Partners, scoresOf: scoresOf, playedOf: playedOf }; return; }

  // ---- in the app ----
  var A = root.keddieAccount, F = root.keddieFriends, P = null, user = null, last = 0;
  function tell() { root.dispatchEvent(new CustomEvent('keddie-partners')); }
  function follow() { var u = A.user(); if (u === user) return; user = u; if (!u) localStorage.removeItem(MEM); P = u ? new Partners({ ls: localStorage, user: u, rpc: A.rpc, changed: tell, ready: function () { return A.settled() && F.username().state === 'ok'; } }) : null; last = 0; tell(); }
  function look(now) { if (!P || document.hidden) return; if (now || Date.now() - last > Math.min(12e4, 3 * A.pace()) || P.pending()) { if (!now && Date.now() - last < 8000) return; last = Date.now(); P.run().catch(function () {}); } }
  function failed(e) { var m = String(e && e.message || ''); console.warn('partners', e); A.toast(navigator.onLine === false || e instanceof TypeError ? 'No connection. Try again when you have signal' : /already_in_round/.test(m) ? 'You already have this round' : /no_such_round/.test(m) ? 'This round is no longer here' : /no_such_player/.test(m) ? 'This player is no longer here' : 'That didn’t work. Please try again', /already|no_such/.test(m) ? 'warn' : 'bad'); if (/no_such_round|already/.test(m)) look(true); throw e; }
  var none = function () { return Promise.reject(new Error('signed out')); };
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  root.keddiePartners = {
    scoresOf: scoresOf, playedOf: playedOf,   // for people.js
    state: function (r, u) { return P ? P.state(r, u) : ''; },
    sent: function (r, u) { return !!P && P.sent(r, u); },
    takeBack: function (r, u) { return P ? P.takeBack(r, u) : none(); },
    card: async function (r, p) { if (!P) return null; var s = p.sent, id = p.userId ? P.cardId(r, p.userId) : s && root.keddieCards.state(s) === 'saved' ? s.id : ''; if (!id) return null; var c = await A.rpc('see_card', { card: id }); return c ? F.round(c) : null; },
    news: function () { return P ? P.news() : []; },
    answer: async function (id, what) { if (!P) return none(); var mine = P; try { var c = await P.answer(id, what); } catch (e) { return failed(e); } if (!c) return '';
      for (var i = 0; what === 'add' && i < 8 && P === mine && !P.localId(c); i++) { await A.run(); if (!P.localId(c)) await pause(600); } look(true); return (P && P.localId(c)) || 'c' + c; },
    block: function (id) { if (!P) return none(); return A.rpc('block', { player: id }).then(function () { P.forget(id); F.gone(id); look(true); }, failed); },
    unblock: function (id) { if (!P) return none(); return A.rpc('unblock', { player: id }).then(function () { look(true); tell(); }, failed); },
    blocks: function () { return P ? A.rpc('my_blocks', {}).then(function (l) { return (l || []).map(function (p) { return Object.assign({}, p, { name: (p.name || '').trim() || '@' + p.handle }); }); }) : none(); },
    refresh: function () { look(true); }
  };
  root.addEventListener('keddie-account', follow); root.addEventListener('online', function () { look(true); }); document.addEventListener('visibilitychange', function () { look(); }); setInterval(look, 5000); follow();
})(typeof window === 'undefined' ? globalThis : window);
