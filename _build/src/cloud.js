/* Keddie cloud saving: keeps the rounds on this phone and the rounds in the account the same. Started by account.js after a sign-in.
   The phone always saves first; this runs afterwards, so no signal changes nothing. Tables and rules: cloud/001_accounts.sql.

   How it knows what changed: after every sync it remembers a fingerprint of each round and the cloud's change number ("rev"). Next time:
     fingerprint differs = changed here · rev is higher = changed in the cloud · round gone but remembered = deleted here.
   So no screen has to report anything.

   Safety rules:
     - Nothing goes up before the player said yes (approve), and never into another account than the one they said yes for.
     - Sample rounds (ids r0, r1, ...) never go up.
     - If many rounds are suddenly gone at once (reset, test data, a cleared phone), nothing is deleted in the cloud: state "held", the player decides.
     - Changed in both places: hole by hole, the newer change wins where both touched the same hole, and the losing version stays in "lost" (last 10).
     - A phone that was cleared (reset in Settings, storage lost) but still remembers what it saved starts over as if it were new: everything comes back from the
       account, nothing is deleted or saved over (David's phone, 2026-12-31: the empty profile had replaced the real one).
     - Reset for phone and account (013_clear.sql): the account counts its resets, each phone remembers the last one it knows ("era"). A phone that is behind empties itself
       before it saves anything. Only a round being played there, or started after the reset, stays.
     - The first time an account meets a phone, a round that exists on both sides but differs is not touched: it waits in "review".
   After rounds came in, onApply() must redraw the open screens at once: a screen that still holds the old list would save it over the new one. */
(function (root) {
  var DATA = 'mycaddie.data', MEM = 'keddie.cloud', SIGNED = 'mycaddie.signedOn', JOINED = 'mycaddie.joined', SEEN = 'mycaddie.notesSeen';   // SEEN = notifications the player has looked at, so the red dot goes away on every phone
  var HOLE = ['score', 'putts', 'fw', 'tee', 'pickup', 'src', 'saved'];   // what partners may see of a hole; everything else is private until it is named here
  var CARD = ['start', 'from', 'par', 'total', 'hcp', 'kind', 'scoring', 'track', 'tee', 'name', 'complete', 'live', 'manual', 'verified', 'pars', 'seenBy', 'route'];   // seenBy = who may see this round, if the player chose; it travels with the card, so the server never has scores without it. route = the line from the first tee to the last green, without times (005_routes.sql); the raw points go through tracks.js
  // not in CARD on purpose: lastAt, importedAt. They tell the time of day, and that stays private
  var COURSE = ['course', 'courseId', 'club', 'layout'], OWN = ['id', 'date', 'teeTime', 'visibility', 'holes'];
  var LOCAL_ONLY = { rounds: 1, openBag: 1, cleared: 1 };
  var VIS = { me: 'only_me', followers: 'followers', everyone: 'everyone' }, SIV = { only_me: 'me', followers: 'followers', everyone: 'everyone' };

  function sorted(v) { if (Array.isArray(v)) return v.map(sorted); if (v && typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function (k) { if (v[k] !== undefined) o[k] = sorted(v[k]); }); return o; } return v; }
  // the database returns keys in its own order, so the order must not count
  function print(v) { var s = JSON.stringify(sorted(v)) || '', a = 0xdeadbeef, b = 0x41c6ce57, i, c; for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function take(from, keys) { var o = {}; keys.forEach(function (k) { if (from[k] !== undefined) o[k] = from[k]; }); return o; }
  function rest(from, keys) { var o = {}; Object.keys(from).forEach(function (k) { if (keys.indexOf(k) < 0) o[k] = from[k]; }); return o; }
  // takes everything of the player off this phone: rounds, photos, drafts, notes about the account. stay = { round id: 1 } for rounds that stay. dcapp.js answers these calls for photos
  function empty(ls, stay, live) {
    var ks = [], i; for (i = 0; i < ls.length; i++) ks.push(ls.key(i));
    ks.forEach(function (k) { var m = /^mycaddie\.(?:pics|roundPhoto)\.?(.*)$/.exec(k); if (m ? !stay[m[1]] : /^(mycaddie\.(photo|photoOrig|joined|signedOn|round|roundComplete|openRound|openCourse|openClub|social|notesSeen|askCards|offer|startRound|trophiesSeen)|keddie\.(partners|people|kept|photosDeleted|cloud\.tracks))$/.test(k) || (!live && /^mycaddie\.(nextRound|liveHole)$/.test(k))) ls.removeItem(k); });
    ls.setItem('mycaddie.roundDeleted', '1');   // the built-in sample round stays hidden, as with Reset in Settings
  }
  function startedAt(id) { var m = /^[a-z](\d{13})$/.exec(String(id)); return m ? +m[1] : 0; }   // round ids carry their start
  function isSample(id) { return /^r\d+$/.test(String(id)); }

  // one round on the phone <-> round + card + private part in the cloud
  function toCloud(r) {
    var holes = r.holes || [], data = take(r, CARD); data.holes = holes.map(function (h) { return h && take(h, HOLE); });
    return { played_on: r.date, tee_time: r.teeTime || '', course: take(r, COURSE), data: data, visibility: VIS[r.visibility] || 'followers',
      priv: { round: rest(r, CARD.concat(COURSE, OWN)), holes: holes.map(function (h) { return h ? rest(h, HOLE) : null; }) } };
  }
  function toPhone(row, id) {
    var d = row.data || {}, p = row.priv || {}, r = Object.assign({ id: id, date: row.round.played_on, teeTime: row.round.tee_time || '' }, row.round.course, rest(d, ['holes']), p.round, { visibility: SIV[row.visibility] || 'followers' });
    r.holes = (d.holes || []).map(function (h, i) { return h && Object.assign({}, h, (p.holes || [])[i]); }); return r;
  }
  // saved by an older app that didn't know one of CARD's names yet: that thing lies in the private part, so this phone sends the round once more
  function odd(row) { var p = (row.priv || {}).round || {}; return CARD.some(function (k) { return p[k] !== undefined; }); }
  // fingerprint of what would be sent, so an old round without "visibility" or "teeTime" isn't seen as changed after a trip through the cloud
  function mark(r) { return print(toCloud(r)); }
  function marks(r) { return (r.holes || []).map(function (h) { return h ? print([take(h, HOLE), rest(h, HOLE)]) : ''; }); }
  // was = fingerprints of the holes both sides last agreed on: a hole only one side touched is taken from that side
  function join(win, lose, was) { var r = copy(win), a = marks(win), b = marks(lose); r.holes = (win.holes || []).map(function (h, i) { var o = (lose.holes || [])[i]; if (o === undefined) return h;
    if (was && was.length > i) return a[i] === was[i] && b[i] !== was[i] ? copy(o) : h; return (!h || (h.score == null && !h.pickup)) && o && (o.score != null || o.pickup) ? copy(o) : h; }); if (r.route === undefined && lose.route !== undefined) r.route = copy(lose.route); return r; }
  // what is remembered after a round is equal on both sides (send = the phone still has to send its version)
  function seal(base, r, send) { return Object.assign({}, base, { mark: send ? 'send' : mark(r), holes: marks(r), sending: undefined }); }

  // o: ls (localStorage), api (see rest below), user (account id), uuid(), now(), onApply(), live() = id of the round being played or '', onCleared() = this phone was emptied because another one did a reset
  function Sync(o) {
    var ls = o.ls, api = o.api, now = o.now || Date.now, busy = null, again = false, live = null, self = this;
    // straight after rounds were written, before anything else happens: a screen that still holds the old list would save it over the new one
    function shown(m) { if (!m.changed) return; delete m.changed; keep(m); if (o.onApply) o.onApply(); }
    function read(k, d) { try { var v = JSON.parse(ls.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
    function fresh() { return { user: o.user, ok: false, since: null, met: false, rounds: {}, parts: {}, dirty: {}, lost: [], review: {}, held: null }; }
    // during a run everybody works on the same copy, or a score typed meanwhile would go unnoticed
    function mem() { if (live) return live; var m = read(MEM, null); return m && m.user === o.user ? m : fresh(); }
    function keep(m) { ls.setItem(MEM, JSON.stringify(m)); }
    function mine() { return (read(DATA, {}).rounds || []).filter(function (r) { return r && r.id != null && r.date && !isSample(r.id); }); }
    function parts() { var d = read(DATA, {}), p = {}; Object.keys(d).forEach(function (k) { if (!LOCAL_ONLY[k] && d[k] != null && /^[a-zA-Z]{1,40}$/.test(k)) p[k] = d[k]; });
      var s = read(SIGNED, null), j = ls.getItem(JOINED); if (s) p.signedOn = s; if (j) p.joined = j; s = read(SEEN, null); if (s) p.notesSeen = s; return p; }
    // empty here although the account has it. The profile gets its email back at sign-in, that alone is no profile
    function bare(k, v) { return v == null || (typeof v === 'object' && !Object.keys(v).some(function (x) { return k !== 'profile' || (x !== 'email' && x !== 'authProvider' && v[x] !== '' && v[x] != null); })); }
    function cleared(m) {
      var p = parts(), known = Object.keys(m.parts).filter(function (k) { return k !== 'signedOn' && k !== 'joined' && k !== 'notesSeen'; }), had = Object.keys(m.rounds).some(function (id) { return m.rounds[id].rev; });
      if (!known.length && !had) return false; if (ls.getItem(DATA) == null) return true;
      var lost = known.filter(function (k) { return bare(k, p[k]) && m.parts[k].mark !== (p[k] === undefined ? null : print(p[k])); });
      return (lost.length > 1 && lost.length * 2 >= known.length) || (had && !mine().length && lost.indexOf('profile') >= 0);
    }
    // photos.js sees "clears" go up and forgets too
    function startOver(m) { Object.assign(m, { since: null, met: false, rounds: {}, parts: {}, dirty: {}, review: {}, held: null, clears: (m.clears || 0) + 1 }); delete m.sure; keep(m); }
    // the account was reset. mine_ = by this phone, just now: everything goes
    function wipe(m, c, mine_) {
      var live = !mine_ && o.live ? o.live() : '', d = read(DATA, {}), old = d.profile || {}, stay = {}, rs = mine_ ? [] : mine().filter(function (r) { return String(r.id) === live || startedAt(r.id) > Date.parse(c.at); });
      rs.forEach(function (r) { stay[r.id] = 1; }); empty(ls, stay, live);
      ls.setItem(DATA, JSON.stringify({ rounds: rs, profile: take(old, ['email', 'authProvider']) })); startOver(m); m.era = c.n; m.lost = []; delete m.ticket; m.changed = true; keep(m);
    }
    function era(m, rows) {
      var c = (rows.find(function (x) { return x.part === 'cleared'; }) || {}).data || { n: 0 }, t = m.ticket; delete m.parts.cleared;
      if (m.era === undefined) m.era = m.met || Object.keys(m.rounds).length || Object.keys(m.parts).length ? 0 : c.n;
      if (c.n <= m.era) return;
      // our own reset, only the answer got lost. The player was told that it failed: what they changed or opened since stays, and goes up as new
      if (t && t.by === c.by) { if (t.was !== print(read(DATA, {}))) { startOver(m); m.era = c.n; delete m.ticket; keep(m); return; } wipe(m, c, true); return; }
      wipe(m, c); if (o.onCleared) o.onCleared();
    }
    // Reset for phone and account. First the account, all or nothing, then this phone. clean() = the screen's own reset. Gives back the pictures to delete. Fails without touching anything here
    this.clear = async function (clean) {
      if (busy) await Promise.race([busy.catch(function () {}), new Promise(function (ok, no) { setTimeout(function () { no(new TypeError('busy')); }, 20000); })]);
      var m = mem(); m.ticket = { by: o.uuid(), was: print(read(DATA, {})) }; keep(m); var a = await api.clear(m.ticket.by);
      m = mem(); m.ok = true; if (clean) try { clean(); } catch (e) { console.warn('reset', e); } wipe(m, a, true); delete m.changed;
      a.parts.forEach(function (x) { if (x.part === 'cleared') return; var d = x.part === 'profile' ? Object.assign({}, read(DATA, {}).profile, x.data) : x.data; applyPart(x.part, d); m.parts[x.part] = { rev: x.rev, mark: print(x.data) }; });
      m.met = true; keep(m); return { files: a.files || [], clears: m.clears };
    };
    function lose(m, id, r, why) { m.lost.unshift({ id: id, at: now(), why: why, round: r }); m.lost.length = Math.min(m.lost.length, 10); }

    // write rounds that came in. Reads the phone again right before, so a score typed meanwhile is never lost: such a round waits for the next turn
    function apply(m, list) {
      if (!list.length) return; var d = read(DATA, {}), rs = d.rounds || [], did = 0;
      list.forEach(function (x) {
        var i = rs.findIndex(function (r) { return r && String(r.id) === x.id; }), cur = i < 0 ? null : mark(rs[i]);
        if (cur !== x.was) return;
        if (!x.round) { if (i >= 0) rs.splice(i, 1); delete m.rounds[x.id]; }
        else { if (i >= 0) rs[i] = x.round; else { i = rs.findIndex(function (r) { return r && String(r.date) < String(x.round.date); }); rs.splice(i < 0 ? rs.length : i, 0, x.round); } m.rounds[x.id] = x.base; }
        delete m.dirty[x.id]; did++;
      });
      if (did) { d.rounds = rs; ls.setItem(DATA, JSON.stringify(d)); m.changed = true; }
    }
    function applyPart(k, v) { if (k === 'signedOn') ls.setItem(SIGNED, JSON.stringify(v)); else if (k === 'joined') ls.setItem(JOINED, v); else if (k === 'notesSeen') ls.setItem(SEEN, JSON.stringify(v)); else { var d = read(DATA, {}); d[k] = v; ls.setItem(DATA, JSON.stringify(d)); } }

    // send one round. Every half-finished send can simply be repeated: the ids are remembered before the first byte leaves
    async function push(m, id, r, base) {
      var c = toCloud(r), day = read(SIGNED, {})[id], sig = r.complete ? (day ? day + 'T12:00:00Z' : r.date + 'T12:00:00Z') : null;
      var card = { data: c.data, visibility: c.visibility, signed_at: sig, deleted_at: null }, got;
      if (!base) { base = m.rounds[id] = { round: o.uuid(), card: o.uuid(), rev: 0, mine: true }; keep(m); }
      if (!base.rev) {
        var rid = await api.addRound({ id: base.round, started_by: o.user, local_id: id, played_on: c.played_on, tee_time: c.tee_time, course: c.course }); if (rid !== base.round) base.round = rid;
        got = await api.addCard(Object.assign({ id: base.card, round_id: base.round, owner: o.user, keeper: o.user }, card));
        if (got.id !== base.card || got.rev > 1) { base.card = got.id; base.rev = got.rev; keep(m); return false; }   // it was already there: compare first
      } else { base.sending = print([card.data, card.visibility]); keep(m); got = await api.setCard(base.card, base.rev, card); if (!got) { delete base.sending; return false; } }   // somebody was faster: next pull sorts it out
      base.rev = got.rev; base.mark = null; delete base.sending; m.rounds[id] = base; keep(m);
      if (base.mine) await api.setRound(base.round, { played_on: c.played_on, tee_time: c.tee_time, course: c.course });
      await api.putPrivate(base.card, o.user, c.priv);
      m.rounds[id] = seal(base, r); if (m.rounds[id].mark === mark((mine().find(function (x) { return String(x.id) === id; }) || r))) delete m.dirty[id]; keep(m); return true;
    }

    // the round's id on this phone. The server hides the round of a card that was deleted in somebody else's round (before 007b_deleted_cards.sql), then "round" is null
    function idOf(row, m) { if (row.round) return row.round.started_by === o.user ? String(row.round.local_id) : 'c' + row.id; return (m && Object.keys(m.rounds).find(function (k) { return m.rounds[k].card === row.id; })) || 'c' + row.id; }
    async function pull(m) {
      var rows = await api.pullCards(m.since), locals = {}, seen = m.since, hold = null, list = []; mine().forEach(function (r) { locals[String(r.id)] = r; });
      // one round that can't be read never stops the others (David's test, 2027-01-01: a deleted round blocked everything after it). It is asked for again next time
      rows.forEach(function (row) { if (!seen || row.changed_at > seen) seen = row.changed_at; try { if (!row.round && !row.deleted_at) throw new Error('no round'); one(row); } catch (e) { if (!hold || row.changed_at < hold) hold = row.changed_at; console.warn('cloud: one round left out', row.id, e); } });
      function one(row) {
        var id = idOf(row, m), base = m.rounds[id], r = locals[id], here = r ? mark(r) : null;
        if (base && base.rev >= row.rev) return;   // known, or our own half-finished send, which push repeats
        // our own save arrived, only the answer got lost: go on from there
        if (base && base.card === row.id && !row.deleted_at && (base.rev ? base.sending && row.rev === base.rev + 1 && base.sending === print([row.data, row.visibility]) : row.rev === 1)) { base.rev = row.rev; base.mark = null; delete base.sending; return; }
        var nb = { round: row.round_id, card: row.id, rev: row.rev, mine: row.round ? row.round.started_by === o.user : !!(base && base.mine) };
        if (row.deleted_at) {
          if (!r) { delete m.rounds[id]; return; }
          if (base && base.mark === here) { list.push({ id: id, was: here, round: null }); return; }
          m.rounds[id] = Object.assign(nb, { mark: null }); return;   // deleted there, changed here: the change wins and brings it back
        }
        var there = toPhone(row, id), tm = mark(there), old = odd(row);
        if (!r) { list.push({ id: id, was: null, round: there, base: seal(nb, there, old) }); return; }   // new, or deleted here and changed there since: the change wins
        if (here === tm) { m.rounds[id] = seal(nb, there, old); delete m.review[id]; return; }
        if (!base) { m.review[id] = { base: nb, there: there }; return; }
        if (base.mark === here) { list.push({ id: id, was: here, round: there, base: seal(nb, there, old) }); return; }
        var newer = (m.dirty[id] || 0) > Date.parse(row.changed_at), out = newer ? join(r, there, base.holes) : join(there, r, base.holes); lose(m, id, newer ? there : r, 'both');
        list.push({ id: id, was: here, round: out, base: seal(nb, there, old || mark(out) !== tm) });
      }
      apply(m, list); m.since = hold || seen; keep(m); shown(m);
    }

    async function syncParts(m, rows) {
      var here = parts(), there = {}, k; rows.forEach(function (x) { if (x.part !== 'cleared') there[x.part] = x; });
      for (k of Object.keys(Object.assign({}, here, there))) {
        var h = here[k], t = there[k], b = m.parts[k], hp = h === undefined ? null : print(h), tp = t ? print(t.data) : null;
        if (hp === tp) { m.parts[k] = { rev: t.rev, mark: hp }; delete m.dirty['part ' + k]; continue; }
        if (t && k === 'profile' && bare(k, h) && !bare(k, t.data)) b = null;   // never an empty profile over a real one
        var chHere = hp !== null && (!b || b.mark !== hp), chThere = t && (!b || b.rev < t.rev);
        if (t && chThere && (!chHere || !b || (m.dirty['part ' + k] || 0) < Date.parse(t.changed_at))) {
          if (chHere && !bare(k, h)) lose(m, 'part ' + k, h, 'both');
          if (hp === (parts()[k] === undefined ? null : print(parts()[k]))) { applyPart(k, t.data); m.changed = true; m.parts[k] = { rev: t.rev, mark: tp }; }
        } else if (chHere) { shown(m); var rev = t ? await api.setPart(o.user, k, t.rev, h) : await api.addPart(o.user, k, h); if (rev) m.parts[k] = { rev: rev, mark: hp }; }
        delete m.dirty['part ' + k]; keep(m);
      }
      shown(m);
    }

    // remembers WHEN something changed here; call it after every save on the phone
    this.noticed = function () { var m = mem(), n = 0, p = parts(); if (!m.ok) return; mine().forEach(function (r) { var b = m.rounds[r.id]; if ((!b || b.mark !== mark(r)) && !m.dirty[r.id]) { m.dirty[r.id] = now(); n++; } });
      Object.keys(p).forEach(function (k) { var b = m.parts[k], d = 'part ' + k; if ((!b || b.mark !== print(p[k])) && !m.dirty[d]) { m.dirty[d] = now(); n++; } }); if (n) keep(m); };
    this.cleared = function () { var m = mem(); return m.ok && cleared(m); };
    this.approve = function () { var m = mem(); m.ok = true; m.user = o.user; keep(m); };
    // before the yes, only reading: whether every round on this phone is in there just the same (then there is nothing to ask)
    this.compare = async function () { var there = {}; (await api.pullCards(null)).forEach(function (row) { if (row.deleted_at || !row.round) return; var id = idOf(row); there[id] = mark(toPhone(row, id)); });
      var rs = mine(); return { same: rs.length > 0 && rs.every(function (r) { return there[String(r.id)] === mark(r); }) }; };
    // for "12 rounds on this phone, 3 waiting"
    this.status = function () { var m = mem(), rs = mine(); return { ok: m.ok, here: rs.length, saved: rs.filter(function (r) { var b = m.rounds[r.id]; return b && b.mark === mark(r); }).length, review: Object.keys(m.review), held: m.held, lost: m.lost.length }; };
    // both versions of the rounds that wait for the player
    this.reviews = function () { var m = mem(), rs = mine(); return Object.keys(m.review).map(function (id) { return { id: id, here: rs.find(function (r) { return String(r.id) === id; }), there: m.review[id].there }; }).filter(function (x) { return x.here; }); };
    // a round from the review list: keep the phone's or the cloud's version; the other one stays in "lost"
    this.choose = function (id, side) { var m = mem(), v = m.review[id], r = mine().find(function (x) { return String(x.id) === id; }); if (!v || !r) return; delete m.review[id];
      if (side === 'cloud') { lose(m, id, r, 'chosen'); apply(m, [{ id: id, was: mark(r), round: v.there, base: seal(v.base, v.there) }]); } else { lose(m, id, v.there, 'chosen'); m.rounds[id] = seal(v.base, v.there, true); } keep(m); };
    // answer to "held": delete = yes, they're meant to be gone; otherwise they come back from the cloud
    this.release = function (del) { var m = mem(); if (!m.held) return; if (!del) { m.held.forEach(function (id) { delete m.rounds[id]; }); m.since = null; } else m.sure = m.held; m.held = null; keep(m); };

    async function once() {
      var m = live = mem(); if (m.ok && cleared(m)) startOver(m); if (!m.ok) return;
      var rows = await api.pullParts(); era(m, rows);
      if (m.held) { var now_ = mine().map(function (x) { return String(x.id); }), still = m.held.filter(function (id) { return now_.indexOf(id) < 0; }); m.held = still.length ? still : null; keep(m); if (m.held) return; }   // the rounds are back (Open file): nothing to ask any more
      await pull(m); if (cleared(m)) { startOver(m); again = true; return; }   // cleared during the pull
      var rs = mine(), here = {}, r, b; rs.forEach(function (x) { here[String(x.id)] = 1; });
      var gone = Object.keys(m.rounds).filter(function (id) { return !here[id] && m.rounds[id].rev; }), known = Object.keys(m.rounds).length, sure = m.sure || [];
      if (gone.length > 2 && gone.length * 3 > known && !gone.every(function (id) { return sure.indexOf(id) >= 0; })) { m.held = gone; keep(m); return; }
      delete m.sure;
      for (var id of gone) { b = m.rounds[id]; var d = await api.setCard(b.card, b.rev, { deleted_at: new Date(now()).toISOString() }); if (d) { delete m.rounds[id]; keep(m); } else { m.since = null; again = true; } }
      for (r of rs) { id = String(r.id); b = m.rounds[id]; if (m.review[id] || (b && b.mark === mark(r))) continue; if (!await push(m, id, r, b)) { m.since = null; again = true; } }
      await syncParts(m, rows); m.met = true; keep(m);
    }
    // one run at a time; a call during a run starts one more afterwards. Errors (no signal) reach the caller, the next run picks up where it stopped
    this.run = function () { if (busy) { again = true; return busy; } busy = (async function () { try { for (var i = 0; i < 4; i++) { again = false; await once(); if (!again) break; } return self.status(); } finally { var m = live; busy = null; live = null; if (m) shown(m); } })(); return busy; };
  }

  // the cloud's side, over Supabase's web interface. token() returns the current sign-in, or a promise of it
  function rest_(o) {
    async function call(method, path, body, prefer) {
      var r = await (o.fetch || fetch)(o.url + '/rest/v1/' + path, { method: method, headers: Object.assign({ apikey: o.key, Authorization: 'Bearer ' + await o.token(), 'Content-Type': 'application/json' }, prefer ? { Prefer: prefer } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
      var t = await r.text(), j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok) { var e = new Error((j && j.message) || 'http ' + r.status); e.status = r.status; e.code = j && j.code; throw e; } return j;
    }
    var q = encodeURIComponent, back = 'return=representation', dup = function (e) { if (e.code !== '23505') throw e; };
    return {
      // changed_at is set when a save starts, so look back a little; rows already known are skipped by their rev
      pullCards: async function (since) { var out = [], page, n = 200; do { page = await call('GET', 'cards?select=id,round_id,rev,changed_at,deleted_at,visibility,data,round:rounds(started_by,local_id,played_on,tee_time,course),card_private(data)&owner=eq.' + q(o.user) + (since ? '&changed_at=gte.' + q(new Date(Date.parse(since) - 60000).toISOString()) : '') + '&order=changed_at,id&limit=' + n + '&offset=' + out.length); out = out.concat(page); } while (page.length === n);
        return out.map(function (x) { var p = x.card_private; p = Array.isArray(p) ? p[0] : p; x.priv = p ? p.data : null; delete x.card_private; return x; }); },
      addRound: async function (row) { try { await call('POST', 'rounds', row, 'return=minimal'); return row.id; } catch (e) { dup(e); return (await call('GET', 'rounds?select=id&started_by=eq.' + q(row.started_by) + '&local_id=eq.' + q(row.local_id)))[0].id; } },
      addCard: async function (row) { try { return (await call('POST', 'cards?select=id,rev', row, back))[0]; } catch (e) { dup(e); var x = (await call('GET', 'cards?select=id,rev&owner=eq.' + q(row.owner) + '&round_id=eq.' + q(row.round_id)))[0]; return x; } },
      setCard: async function (id, rev, p) { return (await call('PATCH', 'cards?select=id,rev&id=eq.' + q(id) + '&rev=eq.' + rev, p, back))[0] || null; },
      setRound: function (id, p) { return call('PATCH', 'rounds?id=eq.' + q(id), p, 'return=minimal'); },
      putPrivate: async function (card, owner, data) { var x = await call('PATCH', 'card_private?select=rev&card_id=eq.' + q(card), { data: data }, back); if (!x.length) await call('POST', 'card_private', { card_id: card, owner: owner, data: data }, 'return=minimal'); },
      clear: function (ticket) { return call('POST', 'rpc/clear_my_data', { ticket: ticket }); },
      pullParts: function () { return call('GET', 'private_parts?select=part,rev,changed_at,data'); },
      addPart: async function (u, k, v) { try { return (await call('POST', 'private_parts?select=rev', { user_id: u, part: k, data: v }, back))[0].rev; } catch (e) { dup(e); return null; } },
      setPart: async function (u, k, rev, v) { var x = await call('PATCH', 'private_parts?select=rev&part=eq.' + q(k) + '&rev=eq.' + rev, { data: v }, back); return x[0] ? x[0].rev : null; }
    };
  }
  var out = { Sync: Sync, rest: rest_, toCloud: toCloud, toPhone: toPhone, mark: mark, isSample: isSample };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.keddieCloud = out;
})(typeof window === 'undefined' ? globalThis : window);
