/* Keddie likes and comments on rounds (window.keddieReactions). Server side and rules: cloud/009_reactions.sql. Whoever may see a signed round may like it and comment on it.
   round = the id the screens use: an own round's id, or 'f…' of a friend's or partner's round. The own round can't be liked.
     of(round)              { likes, liked, comments, who: [the three newest people who liked it] }, or null = not known yet, or nobody can react to it (not signed, not saved online, signed out): show no buttons.
                            Asking is enough: a round that isn't known is looked up, and the event tells when it is there. What came last is kept for the time without signal
     like(round, yes)       shows at once; true = on its way, null = no username yet (the message says so). Failures show their own message and it goes back
     likes(round)           promise of [person + follow]
     comments(round)        promise of [{ id, who, words, at, mine, drop }], oldest first. drop = may be removed by this player (their own, or any on their own round)
     add(round, words)      promise of the new comment; at most 500 letters. Failures show their own message, so keep the words in the field until the promise is there
     remove(round, id), report(round, id)   promises. A reported comment is gone for whoever reported it
     news()                 for Notifications, newest first, 30 days: [{ id, kind: 'like', round, at, who (the newest), count }, { id, kind: 'comment', round, at, who, words, mine: true = my round, player: whose round }]
                            round is '' if it isn't on this phone. The id of a 'like' changes with every new like, so the red dot comes back
     refresh()              looks for news now
   Event "keddie-reactions" on window = something changed. */
(function (root) {
  var MEM = 'keddie.reactions', CLOUD = 'keddie.cloud', DATA = 'mycaddie.data', OLD = 12e4;
  function called(p) { return Object.assign({}, p, { name: (p.name || '').trim() || '@' + p.handle }); }
  // o: ls, user, rpc(name, args), now(), changed(), ready(), me() = { id, handle, name } of this player
  function Reactions(o) {
    var ls = o.ls, now = o.now || Date.now, self = this, busy = null, turn = {}, want = {}, asked = {}, shown = {};
    function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
    function mem() { var m = read(MEM); return m && m.user === o.user ? m : { user: o.user, cards: {}, news: [] }; }
    function keep(m) { var v = JSON.stringify(m); if (ls.getItem(MEM) === v) return; ls.setItem(MEM, v); if (o.changed) o.changed(); }
    function saved() { var c = read(CLOUD); return (c && c.user === o.user && c.rounds) || {}; }
    function own(id) { var b = saved()[id]; return b && b.rev ? b.card : ''; }
    function cardOf(id) { id = String(id == null ? '' : id); return own(id) || (/^f[0-9a-f-]{36}$/.test(id) ? id.slice(1) : ''); }
    function roundOf(card) { var r = saved(), id = Object.keys(r).find(function (k) { return r[k].card === card; }); return id || (o.known && o.known('f' + card) ? 'f' + card : ''); }
    this.cardOf = cardOf; this.isOwn = function (id) { return !!own(String(id)); };

    this.of = function (id) { var c = cardOf(id); if (!c) return null; shown[c] = now(); if (!asked[c] || now() - asked[c] > OLD) want[c] = 1; var x = mem().cards[c]; return x ? { likes: x.likes, liked: x.liked, comments: x.comments, who: x.who.map(called) } : null; };
    this.waiting = function () { return Object.keys(want).length > 0; };
    // the numbers of all rounds somebody asked for, and the news. A tap that happened meanwhile wins over the answer (turn)
    this.run = function (news) {
      if (busy) return busy; if (!o.ready()) return Promise.resolve();
      busy = (async function () {
        for (var l = Object.keys(want).slice(0, 100); l.length; l = Object.keys(want).slice(0, 100)) {
          var t = {}; l.forEach(function (c) { t[c] = turn[c]; }); var a = await o.rpc('reactions', { cards: l }), m = mem();
          l.forEach(function (c) { delete want[c]; asked[c] = now(); if (t[c] !== turn[c]) return; if (a && a[c]) m.cards[c] = Object.assign({ at: now() }, a[c]); else delete m.cards[c]; });
          var all = Object.keys(m.cards); if (all.length > 200) all.sort(function (x, y) { return m.cards[x].at - m.cards[y].at; }).slice(0, all.length - 200).forEach(function (c) { delete m.cards[c]; }); keep(m);
        }
        if (news) { var n = await o.rpc('reaction_news', {}), k = mem(); k.news = n || []; keep(k); }
      })().finally(function () { busy = null; }); return busy;
    };
    function change(c, f) { var m = mem(), x = m.cards[c]; turn[c] = (turn[c] || 0) + 1; if (x) { f(x); keep(m); } }
    // quick taps on and off: only the last one counts, one call at a time
    var goal = {}, going = {};
    this.like = function (id, yes) {
      var c = cardOf(id), me = o.me(); if (!c) return Promise.reject(new Error('no_such_round')); yes = !!yes;
      function show(y) { change(c, function (x) { if (x.liked === y) return; x.liked = y; x.likes = Math.max(0, x.likes + (y ? 1 : -1)); x.who = x.who.filter(function (p) { return p.id !== me.id; }); if (y) x.who = [me].concat(x.who).slice(0, 3); }); }
      show(yes); goal[c] = yes; if (going[c]) return going[c];
      return going[c] = (async function () { var done; try { while (done !== goal[c]) { var g = goal[c]; await o.rpc('like_round', { card: c, yes: g }); done = g; } } catch (e) { show(done === undefined ? !goal[c] : done); throw e; } finally { delete going[c]; delete goal[c]; turn[c]++; want[c] = 1; } })();
    };
    this.likes = async function (id) { var c = cardOf(id); return c ? (await o.rpc('likes_of', { card: c }) || []).map(called) : []; };
    function tidy(x) { return Object.assign({}, x, { who: called(x.who) }); }
    this.comments = async function (id) { var c = cardOf(id); if (!c) return []; var l = (await o.rpc('comments_of', { card: c }) || []).map(tidy); change(c, function (x) { if (l.length < 200) x.comments = l.length; }); return l; };
    this.add = async function (id, words) { var c = cardOf(id); if (!c) throw new Error('no_such_round'); var x = await o.rpc('add_comment', { card: c, words: String(words || '') }); change(c, function (y) { y.comments++; }); want[c] = 1; return tidy(x); };
    async function less(id, fn, comment) { var c = cardOf(id), ok = await o.rpc(fn, { comment: comment }); if (ok) change(c, function (x) { x.comments = Math.max(0, x.comments - 1); }); var m = mem(); m.news = m.news.filter(function (n) { return n.id !== comment; }); keep(m); if (c) want[c] = 1; }
    this.remove = function (id, comment) { return less(id, 'drop_comment', comment); };
    this.report = function (id, comment) { return less(id, 'report_comment', comment); };
    this.news = function () { return mem().news.map(function (n) { return Object.assign({}, n, { id: n.id || 'l' + n.card + n.at, round: roundOf(n.card), who: called(n.who), player: n.player && called(n.player) }); }); };
    this.stale = function () { asked = {}; };
    // the rounds a screen showed last: ask again, also when nothing makes the screen ask
    this.again = function () { Object.keys(shown).sort(function (x, y) { return shown[y] - shown[x]; }).slice(0, 30).forEach(function (c) { want[c] = 1; }); };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { Reactions: Reactions }; return; }

  // ---- in the app ----
  var A = root.keddieAccount, F = root.keddieFriends, P = null, user = null, last = 0;
  function tell() { root.dispatchEvent(new CustomEvent('keddie-reactions')); }
  function me() { var p = {}; try { p = (JSON.parse(localStorage.getItem(DATA) || '{}') || {}).profile || {}; } catch (e) {} return { id: user, handle: String(p.handle || '').replace(/^@/, '').toLowerCase(), name: String(p.name || [p.firstName, p.lastName].filter(Boolean).join(' ')).trim() }; }
  function follow() { var u = A.user(); if (u === user) return; user = u; if (!u) localStorage.removeItem(MEM); last = 0;
    P = u ? new Reactions({ ls: localStorage, user: u, rpc: A.rpc, changed: tell, ready: A.settled, me: me, known: function (id) { return F.feed().some(function (r) { return r.id === id; }); } }) : null; tell(); }
  function look(now) { if (!P || document.hidden) return; var p = A.pace(), news = now || Date.now() - last >= p; if (!news && !P.waiting()) return; if (news && A.settled()) { last = Date.now(); if (p < 12e4) P.again(); } P.run(news).catch(function () {}); }
  function failed(e) { var m = String(e && e.message || ''); console.warn('reactions', e); A.toast(navigator.onLine === false || e instanceof TypeError ? 'No connection. Try again when you have signal' : /profile_first/.test(m) ? 'Choose a username first, under You' : /no_such_round/.test(m) ? 'This round is no longer here' : /too_long/.test(m) ? 'That’s too long. 500 letters at most' : /too_many/.test(m) ? 'That’s a lot at once. Try again in an hour' : 'That didn’t work. Please try again', /profile_first|no_such|too_/.test(m) ? 'warn' : 'bad'); throw e; }
  var none = function () { return Promise.reject(new Error('signed out')); }, api = {
    of: function (r) { return P ? P.of(r) : null; },
    like: function (r, yes) { if (!P) return null; if (F.username().state !== 'ok') { failed_(new Error('profile_first')); return null; } P.like(r, yes).catch(failed_); return true; },
    news: function () { return P ? P.news() : []; }, refresh: function () { if (P) P.stale(); look(true); }
  };
  function failed_(e) { try { failed(e); } catch (x) {} }
  ['likes', 'comments'].forEach(function (k) { api[k] = function (r) { return P ? P[k](r) : none(); }; });
  ['add', 'remove', 'report'].forEach(function (k) { api[k] = function (r, x) { return P ? P[k](r, x).catch(failed) : none(); }; });
  root.keddieReactions = api;
  root.addEventListener('keddie-account', follow); root.addEventListener('online', function () { look(true); }); document.addEventListener('visibilitychange', function () { look(); }); setInterval(look, 1000); follow();
})(typeof window === 'undefined' ? globalThis : window);
