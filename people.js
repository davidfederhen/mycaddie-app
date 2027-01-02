/* Keddie partners who aren't on keddie yet (window.keddiePeople). Server side and rules: cloud/011_people.sql. Players on keddie stay with partners.js.
   A partner somebody typed: { name, personId, card } in the round. personId comes from add() for somebody new, or from list(). Everything goes out by itself: the name once the round is saved online, the scores as soon as
   every hole has one, signed or not. Nobody can see them before sent() (012): a new round stays hidden from a link that is out already. Later this file changes the entry itself:
     { name: 'Guest', closed: true, personId }   their time is over. Sending a link brings name and scores back
     { name: 'Guest', gone: true, personId }     the same for somebody without scores: nothing can come back
     { name, userId, personId }                  they joined and have the round: from here on a partner on keddie. Taken back = the typed entry with its scores again
   SCORER
     list()                 people for "Who played?": [{ id, name, rounds: how many together, last: day of the newest }], newest first. Nobody who is closed or has joined
     add(name)              a new id. rename(id, name): in all rounds
     person(round, id)      for the sheet behind a typed partner: { name, total, par, state: 'noscores' | 'unsent' | 'sent' | 'asked' | 'closed' | 'gone', sentAt, until }, times in ms or null. until null = never. 'asked' = connect() waits for an answer
     due(round)             [{ personId } + person()] of everybody typed in this round who can still get something. [] = no sheet
     can()                  '' = a link can be made · 'signin' · 'sync' = the round isn't saved online yet
     link(id)               promise of { url, text }, one link for all rounds of this person, the same one every time. NOT sent yet. Fails with 'signin', 'sync', 'offline' or 'no_scores'
     sent(id)               call it once the share sheet reports success or the text was copied: the 30 days start, closed rounds come back
     unlink(id)             takes the link back. Fails with 'used' if somebody saved the cards meanwhile
     connect(id, userId)    "Mike" is this player. They still confirm
     confirm(id), takeBack(id)   the answer to "Is Mike Tan your Mike?"; id = personId
     card(round, id)        their card of this round, shaped like a friend's round, or null
   PLAYER
     offer()                { personId, by: person, hand, cards: [{ id, day, course, courseId, club, layout, total, par, pars, start, from, holes: [score], own: own round of that day or '' }] } or null. One scorer after the other
     take(ids)              promise of the ids of the rounds. A card with own keeps the own round and joins it. none() = None of these are mine, nobody is told
   news()                   for Notifications, newest first:
     { id, kind: 'soon', personId, name, round, course, day, state: 'noscores' | 'unsent', until }   two days before they leave
     { id, kind: 'joined', personId, name, who, took: [{ round, day, course, total }], until, at }   until = last moment to take back. Without an answer it counts as yes
     { id, kind: 'offer', personId, who, count, at }                                                   somebody says these cards are yours (connect, or a link that was put aside)
     { id, kind: 'takenBack', who, rounds: [{ day, course }], at }
   After a link the screen named CardOffer opens by itself, if there is one.
   Event "keddie-people" on window = something changed. */
(function (root) {
  var MEM = 'keddie.people', DATA = 'mycaddie.data', CLOUD = 'keddie.cloud', HOME = 'https://keddie.app/c/', HOUR = 36e5, DAY = 864e5;
  var lib = typeof require === 'function' && typeof module !== 'undefined' ? require('./partners.js') : root.keddiePartners, scoresOf = lib.scoresOf, playedOf = lib.playedOf;
  function ms(t) { return t ? Date.parse(t) : null; }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function called(p) { return Object.assign({}, p, { name: (p.name || '').trim() || '@' + p.handle }); }
  function cardOf(d) { var h = d.holes || [], c = { holes: h.map(function (x) { return x.score == null ? null : x.score; }) }; if (h.some(function (x) { return x.putts != null; })) c.putts = h.map(function (x) { return x.putts == null ? null : x.putts; }); if (h.some(function (x) { return x.pickup; })) c.pick = h.map(function (x) { return x.pickup ? true : null; }); return c; }
  // the server keeps the place of a round as { course, courseId, club, layout }; the screens get course as text and the rest beside it, as in a round
  function placed(c) { var q = c && c.course && typeof c.course === 'object' ? c.course : null; return q ? Object.assign({}, c, q, { course: q.course || q.club || '' }) : c; }
  function typed(p) { return !!p && !p.userId && !!p.personId && !p.closed && !p.gone; }
  // o: ls, user (null = signed out), rpc, uuid(), now(), changed(), ready() = signed in, synced, with a username; calm() = rounds may be written now; wrote(quiet) = the data was written: save, and redraw unless quiet (no screen shows personLinks, and a redraw would close the sheet that asks for them); claimed(p) = their card went through a link of their own (cards.js)
  function People(o) {
    var ls = o.ls, now = o.now || Date.now, self = this, busy = null, turn = 0;
    function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
    function mem() { var m = read(MEM); return m && m.user === o.user ? m : { user: o.user, sent: {}, wait: {}, people: {}, offers: [], due: {} }; }
    function keep(m) { if (!o.user) return; var v = JSON.stringify(m); if (ls.getItem(MEM) === v) return; ls.setItem(MEM, v); if (o.changed) o.changed(); }
    function rounds() { return ((read(DATA) || {}).rounds || []).filter(Boolean); }
    function base(id) { var m = read(CLOUD), b = m && m.user === o.user && (m.rounds || {})[id]; return b && b.rev ? b : null; }
    function localOf(what, v) { var m = read(CLOUD), r = m && m.user === o.user && m.rounds || {}; return Object.keys(r).find(function (id) { return r[id][what] === v; }) || ''; }
    // reads the phone again right before, writes only if something changed
    function edit(fn, quiet) { var d = read(DATA); if (!d) return false; var was = JSON.stringify(d); fn(d); var is = JSON.stringify(d); if (is === was) return false; ls.setItem(DATA, is); if (o.wrote) o.wrote(!!quiet); return true; }
    function srv(m, rid, pid) { var p = m.people[pid], b = base(rid); return p && b && (p.cards || []).find(function (c) { return c.round === b.round; }) || null; }

    // partners typed in rounds from before, or on an older version: one person per name and round, never closed
    function mark() { if (!o.calm || o.calm()) edit(function (d) { (d.rounds || []).forEach(function (r) { var b = r && base(r.id); if (b && !b.mine) return; (r && r.partners || []).forEach(function (p) { if (p && typeof p === 'object' && p.name && !p.userId && !p.personId && !p.closed && !p.gone) { p.personId = o.uuid(); p.old = true; } }); }); }); }
    function wanted() {
      var w = {}, here = {}, there = {}; rounds().forEach(function (r) { var b = base(r.id); if (!b || !b.mine) return; here[b.round] = 1;
        (r.partners || []).forEach(function (p) { if (!p || !p.personId) return; var k = b.round + ' ' + p.personId; there[k] = 1; if (!typed(p) || (o.claimed && o.claimed(p))) return; var s = scoresOf(r, p); w[k] = { local: String(r.id), round: b.round, person: p.personId, name: p.name, scores: s, old: !!p.old, tag: s ? JSON.stringify(s) : 'name', cleared: !(p.card && p.card.holes || []).some(function (x) { return x != null; }) }; }); });
      return { list: w, here: here, there: there };
    }
    async function send() {
      var w = wanted(), m = mem(), k;
      for (k of Object.keys(w.list)) {
        var x = w.list[k]; if (m.sent[k] === x.tag || m.wait[k] > now() || (x.scores && (m.due || {})[x.person] && !dueFor(m, x.person, x.local))) continue;
        try { if (x.cleared && m.sent[k] && m.sent[k] !== 'name') await o.rpc('clear_person', { person: x.person, round: x.round });   // the card was cleared, the person stays. A single hole opened again clears nothing
          await o.rpc('put_person', { person: x.person, round: x.round, name: x.name, scores: x.scores, old: x.old }); m = mem(); m.sent[k] = x.tag; delete m.wait[k]; keep(m); }
        catch (e) { if (!/no_such_person|not_your_round|no_name|too_many/.test(e.message)) throw e; m = mem(); m.wait[k] = now() + 24 * HOUR; keep(m); }
      }
      // taken out here. As in partners.js: only what this phone had sent itself
      for (k of Object.keys(m.sent)) { if (w.there[k]) continue; var id = k.split(' '); if (w.here[id[0]]) await o.rpc('drop_person', { round: id[0], person: id[1] }); m = mem(); delete m.sent[k]; keep(m); }
    }
    // what the server knows goes into the rounds. Only from a fresh answer: this phone never closes anything by its own clock
    function settle() {
      var m = mem(); if (o.calm && !o.calm()) return false;
      edit(function (d) { (d.rounds || []).forEach(function (r) { if (!r || !r.partners) return; r.partners = r.partners.map(function (p) {
        if (!p || !p.personId) return p; var q = m.people[p.personId], c = srv(m, r.id, p.personId); if (!q) return p;
        if (q.who && p.userId === q.who.id) return p;
        if (q.who && c && c.state === 'taken') return { name: called(q.who).name, userId: q.who.id, personId: p.personId };
        // a round that was never sent to them: they are on keddie now, so it goes the way of partners.js, with the scores kept and its own tap on Send
        if (q.who && typed(p) && (c ? !c.sent && !dueFor(m, p.personId, r.id) : m.sent[(base(r.id) || {}).round + ' ' + p.personId])) { var j = { name: called(q.who).name, userId: q.who.id, personId: p.personId }; if (p.card) j.card = p.card; return j; }
        if (!c) return p; if (c.state === 'closed' || c.state === 'gone') { if (p[c.state]) return p; var g = { name: 'Guest', personId: p.personId }; g[c.state] = true; return g; }
        if ((p.closed || p.userId) && c.data) { var n = { name: q.name || p.name, personId: p.personId, card: cardOf(c.data) }; if (c.until == null) n.old = true; return n; }
        return p; }); }); });
      return true;
    }
    this.pending = function () { var w = wanted(), m = mem(); return Object.keys(w.list).some(function (k) { return m.sent[k] !== w.list[k].tag && !(m.wait[k] > now()); }) || Object.keys(m.sent).some(function (k) { return !w.there[k]; }) || Object.keys(m.due || {}).length > 0; };
    this.run = function () {
      if (busy) return busy; if (!o.user || !o.ready()) return Promise.resolve();
      busy = (async function () { mark(); await send(); await again(); await fetchAll(); })().finally(function () { busy = null; }); return busy;
    };
    // due = shared, but the server doesn't know yet (no signal, or a round wasn't saved online yet): { at, rounds } per person. Until it does, no other round of theirs is uploaded, or it would count as sent too
    function up(id, rid) { var m = mem(), b = base(rid), x = b && wanted().list[b.round + ' ' + id]; return b ? !x || !x.scores || m.sent[b.round + ' ' + id] === x.tag || m.wait[b.round + ' ' + id] > now() : !rounds().some(function (r) { return String(r.id) === rid && (r.partners || []).some(function (p) { return typed(p) && p.personId === id && scoresOf(r, p); }); }); }
    function told(id) { var m = mem(), q = (m.due || {})[id]; if (q && q.rounds.every(function (rid) { return up(id, rid); })) { delete m.due[id]; keep(m); } }
    function dueFor(m, id, rid) { var q = (m.due || {})[id]; return q && q.rounds.indexOf(String(rid)) >= 0 ? q.at : null; }
    async function again() { var some = Object.keys(mem().due || {}); for (var id of some) { try { await o.rpc('person_sent', { person: id }); } catch (e) { if (!/no_such_person/.test(e.message)) throw e; } told(id); } if (some.length) await send(); }
    async function fetchAll() { var t = turn, a = await o.rpc('my_people', {}), b = await o.rpc('my_offers', {}); if (t !== turn) return; var m = mem(); m.people = {}; (a || []).forEach(function (p) { m.people[p.id] = p; }); m.offers = b || []; keep(m); settle(); }
    // a tap of the player: waits for a running look, then asks the server and looks again
    async function act(name, args) { if (busy) await busy.catch(function () {}); turn++; try { return await o.rpc(name, args); } finally { turn++; } }
    async function fresh() { await fetchAll().catch(function () {}); }

    this.add = function () { return o.uuid(); };
    this.rename = async function (id, name) { name = String(name || '').trim().slice(0, 80); if (!name) return; edit(function (d) { (d.rounds || []).forEach(function (r) { (r && r.partners || []).forEach(function (p) { if (typed(p) && p.personId === id) p.name = name; }); }); });
      if (mem().people[id]) { await act('name_person', { person: id, name: name }); await fresh(); } };
    function total(c) { var t = 0, n = 0; (c && c.holes || []).forEach(function (s) { if (s != null) { t += s; n++; } }); return n ? t : null; }
    this.person = function (rid, id) {
      var r = rounds().find(function (x) { return String(x.id) === String(rid); }), p = r && (r.partners || []).find(function (x) { return x && x.personId === id; }); if (!p || p.userId) return null;
      var m = mem(), q = m.people[id], c = srv(m, rid, id), full = !!scoresOf(r, p), due = full && dueFor(m, id, rid), st = p.closed ? 'closed' : p.gone ? 'gone' : due ? 'sent' : c && c.state === 'sent' ? (q.asked ? 'asked' : 'sent') : full ? 'unsent' : 'noscores';
      return { name: p.name, total: total(p.card), par: playedOf(r).par == null ? null : playedOf(r).par, state: st, sentAt: due || (c ? ms(c.sent) : null), until: p.closed || p.gone ? null : c ? ms(c.until) : o.user && !p.old ? now() + 7 * DAY : null };
    };
    this.due = function (rid) { var r = rounds().find(function (x) { return String(x.id) === String(rid); }); return (r && r.partners || []).filter(typed).map(function (p) { return Object.assign({ personId: p.personId }, self.person(rid, p.personId)); }); };
    this.list = function () { var x = {}, m = mem(); rounds().forEach(function (r) { (r.partners || []).forEach(function (p) { if (!typed(p) || (m.people[p.personId] || {}).joined) return; var e = x[p.personId] = x[p.personId] || { id: p.personId, name: p.name, rounds: 0, last: '' }; e.rounds++; if (String(r.date || '') > e.last) { e.last = String(r.date); e.name = p.name; } }); });
      return Object.keys(x).map(function (k) { return x[k]; }).sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : 0; }); };
    this.card = function (rid, id) { var r = rounds().find(function (x) { return String(x.id) === String(rid); }), p = r && (r.partners || []).find(function (x) { return x && x.personId === id; }); if (!typed(p) || total(p.card) == null) return null;
      var c = { id: 'p' + r.id + id, friend: true, date: r.date, teeTime: '', complete: !!scoresOf(r, p), player: { id: '', name: p.name }, guests: [], total: total(p.card), holes: p.card.holes.map(function (s, i) { return { score: s, putts: (p.card.putts || [])[i] == null ? null : p.card.putts[i], fw: null, pickup: !!(p.card.pick || [])[i] }; }) };
      r = playedOf(r); ['course', 'courseId', 'club', 'layout', 'start', 'from', 'par', 'pars', 'kind'].forEach(function (k) { if (r[k] != null) c[k] = r[k]; }); return c; };

    function made(id, url) { var m = mem(); m.made = m.made || {}; m.made[id] = url; keep(m); }
    this.known = function (id) { return Object.keys(mem().sent).some(function (k) { return k.split(' ')[1] === id; }) || !!mem().people[id]; };
    this.link = async function (id) {
      var d = read(DATA) || {}, url = (d.personLinks || {})[id], m = mem(), c = read(CLOUD), r = rounds().find(function (x) { return (x.partners || []).some(function (p) { return p && p.personId === id; }); });
      // after a reset the links of before are dead, but a file opened since may bring them back
      if (url && c && c.user === o.user && c.era && (m.made || {})[id] !== url) { var good = true; try { good = !!await o.rpc('cards_by_link', { token: url.split('/c/')[1] }); } catch (e) {} if (good) made(id, url); else url = ''; }
      if (!url) { if (!self.known(id) || self.pending()) await self.run(); if (!self.known(id)) throw new Error('sync'); url = HOME + await act('person_link', { person: id }); edit(function (x) { x.personLinks = Object.assign({}, x.personLinks); x.personLinks[id] = url; }, true); made(id, url); }
      return { url: url, text: 'I kept the card. You keep the story. Your round' + (r && (r.course || r.club) ? ' at ' + (r.course || r.club) : '') + ': ' + url };
    };
    function forgetLink(id) { edit(function (x) { if (!x.personLinks || !x.personLinks[id]) return; x.personLinks = Object.assign({}, x.personLinks); delete x.personLinks[id]; }, true); }
    this.sent = async function (id) { var m = mem(); m.due = m.due || {}; m.due[id] = { at: now(), rounds: rounds().filter(function (r) { return (r.partners || []).some(function (p) { return p && !p.userId && p.personId === id; }); }).map(function (r) { return String(r.id); }) }; keep(m);
      if (busy) await busy.catch(function () {}); turn++; await self.run().catch(function () {}); };
    this.unlink = async function (id) { try { await act('unlink_person', { person: id }); } catch (e) { if (/used/.test(e.message)) { await fresh(); throw new Error('used'); } throw e; } var m = mem(); if (m.due) delete m.due[id]; keep(m); forgetLink(id); await fresh(); };
    this.connect = async function (id, user) { if (!self.known(id) || self.pending()) await self.run(); await act('connect_person', { person: id, player: user }); await fresh(); };
    this.confirm = async function (id) { await act('keep_person', { person: id }); await fresh(); };
    this.takeBack = async function (id) { await act('take_back', { person: id }); forgetLink(id); await fresh(); };

    this.offer = function (id) { var x = mem().offers.find(function (a) { return a.cards && (!id || a.person === id); }); return x ? { personId: x.person, by: called(x.by), hand: !!x.hand, cards: x.cards.map(function (c) { return Object.assign({}, placed(c), { own: c.own ? localOf('card', c.own) : '', same: !!c.own }); }) } : null; };
    this.take = async function (person, ids) { var x = mem().offers.find(function (a) { return a.person === person; }), own = {}; (x && x.cards || []).forEach(function (c) { if (c.own) own[c.id] = 1; });
      var got = await act('take_cards', { person: person, take: ids.filter(function (i) { return !own[i]; }), same: ids.filter(function (i) { return own[i]; }) }); var m = mem(); m.offers = m.offers.filter(function (a) { return a.person !== person; }); keep(m); await fresh(); return got || []; };
    this.localId = function (card) { return localOf('card', card); };
    this.news = function () {
      var m = mem(), t = now(), out = [], R = rounds();
      R.forEach(function (r) { (r.partners || []).forEach(function (p) { if (!typed(p)) return; var c = srv(m, r.id, p.personId), u = c && ms(c.until); if (!u || u - t > 2 * DAY || u <= t || (c.state !== 'unsent' && c.state !== 'noscores')) return; out.push({ id: 'soon' + c.round + p.personId, kind: 'soon', personId: p.personId, name: p.name, round: r.id, course: r.course || r.club || '', day: r.date, state: self.person(r.id, p.personId).state, until: u, at: u - 2 * DAY }); }); });
      Object.keys(m.people).forEach(function (id) { var p = m.people[id], j = ms(p.joined); if (!j || p.kept || !p.who || t > j + 14 * DAY) return; var took = (p.cards || []).filter(function (c) { return c.state === 'taken'; }).map(function (c) { var l = localOf('round', c.round), r = R.find(function (x) { return String(x.id) === l; }) || {}; return { round: l, day: r.date || '', course: r.course || r.club || '', total: c.total == null ? null : c.total }; });
        out.push({ id: 'joined' + id, kind: 'joined', personId: id, name: p.name || called(p.who).name, who: called(p.who), took: took, until: j + 14 * DAY, at: j }); });
      m.offers.forEach(function (a) { if (a.cards) out.push({ id: 'offer' + a.person + a.at, kind: 'offer', personId: a.person, who: called(a.by), count: a.cards.length, at: ms(a.at) }); if (a.back) out.push({ id: 'back' + a.person + a.at, kind: 'takenBack', who: called(a.by), rounds: a.back.map(placed), at: ms(a.at) }); });
      return out.sort(function (a, b) { return b.at - a.at; });
    };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { People: People }; return; }

  // ---- in the app ----
  var A = root.keddieAccount, F = root.keddieFriends, P = null, user, last = 0, come = false;
  function tell() { root.dispatchEvent(new CustomEvent('keddie-people')); }
  function playing() { return /^(RoundHole|StartRound)$/.test(root.DCApp && root.DCApp.activeName && root.DCApp.activeName() || ''); }
  function make() { var u = A.user() || null; if (u === user) return; user = u; if (!u) localStorage.removeItem(MEM);
    P = new People({ ls: localStorage, user: u, rpc: A.rpc, changed: tell, uuid: uuid, ready: function () { return A.settled() && F.username().state === 'ok'; }, calm: function () { return A.calm() && !playing(); }, wrote: function (quiet) { A.wrote(quiet); if (!quiet) tell(); }, claimed: function (p) { return !!p.sent && root.keddieCards.state(p.sent) === 'saved'; } }); last = 0; tell(); }
  function uuid() { if (root.crypto.randomUUID) return root.crypto.randomUUID(); var b = root.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; var h = [].map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); }
  function look(now) { if (!user || document.hidden) return; if (now || Date.now() - last > 12e4 || P.pending()) { if (!now && Date.now() - last < 8000) return; last = Date.now(); P.run().catch(function () {}); } }
  // after a link: the offer opens once it is here, never over a round, a sheet or somebody typing
  function open() { if (!come || !user || !A.calm() || A.naming() || /^(SignIn|CreateAccount)$/.test(root.DCApp.activeName()) || playing() || document.querySelector('[data-account] [role=dialog]')) return; if (!P.offer()) return; come = false; if (root.DC_SCREENS && root.DC_SCREENS.CardOffer) root.DCApp.go('CardOffer'); }
  function why(e) { var m = String(e && e.message || ''); return navigator.onLine === false || e instanceof TypeError ? 'offline' : (/used|no_scores|signin|sync|too_late|no_such_player|no_such_cards|too_many/.exec(m) || [''])[0]; }
  var SAY = { offline: 'No connection. Try again when you have signal', used: 'Somebody has claimed these cards already', no_scores: 'Add the scores first', too_late: 'The 14 days are over', no_such_player: 'This player is no longer here', no_such_cards: 'These cards are no longer here', too_many: 'That’s a lot for one day. Try again tomorrow', sync: 'Your round isn’t saved online yet. Try again in a moment', signin: 'Sign in first' };
  function failed(e) { var k = why(e); console.warn('people', e); A.toast(SAY[k] || 'That didn’t work. Please try again', k && k !== 'offline' ? 'warn' : 'bad'); look(true); throw new Error(k || (e && e.message)); }
  function need(fn) { return function () { var a = arguments; if (!user) return Promise.reject(new Error('signin')); return Promise.resolve(fn.apply(null, a)).catch(failed); }; }
  // while the cards are on their way the offer stays as it was, so the screen doesn't fall empty
  var held = null; function hold(x, p) { held = x; function free() { held = null; } p.then(free, free); return p; }
  async function bring(cards) { var mine = P, out = []; for (var i = 0; i < 8 && P === mine && cards.some(function (c) { return !P.localId(c); }); i++) { await A.run(); if (cards.some(function (c) { return !P.localId(c); })) await new Promise(function (r) { setTimeout(r, 600); }); } cards.forEach(function (c) { out.push(P.localId(c) || 'c' + c); }); return out; }
  var api = root.keddiePeople = {
    list: function () { return P.list(); }, add: function (n) { return P.add(n); }, person: function (r, i) { return P.person(r, i); }, due: function (r) { return P.due(r); }, card: function (r, i) { return P.card(r, i); }, news: function () { return P.news(); }, offer: function (i) { return held && (!i || held.personId === i) ? held : P.offer(i); },
    can: function () { return !user ? 'signin' : !A.settled() ? 'sync' : ''; },
    // no message of its own: the sheet asks for the link before anybody tapped
    link: function (i) { return user ? P.link(i).catch(function (e) { throw new Error(why(e) || (e && e.message)); }) : Promise.reject(new Error('signin')); },
    rename: need(function (i, n) { return P.rename(i, n); }), sent: need(function (i) { return P.sent(i); }), unlink: need(function (i) { return P.unlink(i); }), connect: need(function (i, u) { return P.connect(i, u); }), confirm: need(function (i) { return P.confirm(i); }),
    takeBack: need(function (i) { return P.takeBack(i).then(function () { A.run(); }); }),
    take: need(function (ids, person) { var x = P.offer(person); if (!x) return []; return hold(x, P.take(x.personId, ids).then(bring)); }), none: need(function (person) { var x = P.offer(person); return x ? P.take(x.personId, []) : []; }),
    came: function () { come = true; look(true); }, refresh: function () { look(true); }
  };
  root.addEventListener('keddie-account', make); root.addEventListener('online', function () { look(true); }); document.addEventListener('visibilitychange', function () { look(); }); setInterval(look, 5000); setInterval(open, 900); make();
})(typeof window === 'undefined' ? globalThis : window);
