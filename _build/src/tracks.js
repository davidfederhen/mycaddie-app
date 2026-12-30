/* Keddie cloud saving, tracks: the raw points of the recorder (KeddieTrack.swift, iPhone app only) go into the account, one text per round. Only the player can
   ever read them. Runs after cloud.js. Table and rules: cloud/005_routes.sql. The line others see is round.route and travels with the round.
     - A track is sent once its round is over (complete, or 16 hours after the start) and the round itself is saved.
     - Nothing comes back to a new phone by itself: window.keddieCloudTracks.get('<round id>') fetches one when a screen needs it. Null = there is none.
     - The account keeps the longer one if two phones have a track of the same round.
     - A deleted round takes its track in the account along (the database does that). */
(function (root) {
  var MEM = 'keddie.cloud.tracks', ROUNDS = 'keddie.cloud', DATA = 'mycaddie.data', LONG = 16 * 36e5;
  function print(s) { var a = 0xdeadbeef, b = 0x41c6ce57, i, c; for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return s.length + '.' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }

  // o: ls, user, api (see rest below), phone = { ids(), read(id) } with promises, or null where nothing is recorded, now(), go() = may go on
  function Tracks(o) {
    var ls = o.ls, api = o.api, now = o.now || Date.now, busy = null, there = null, bad = {}, self = this;
    function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
    function cloud() { var c = read(ROUNDS); return c && c.user === o.user && c.ok && !c.held ? c : null; }
    // items: round id -> { card, mark, done }. done = over for good, never read again. clears: cloud.js started over because the phone was cleared
    function mem(c) { var m = read(MEM); return m && m.user === o.user && m.clears === (c.clears || 0) ? m : { user: o.user, clears: c.clears || 0, items: {} }; }
    function keep(m) { ls.setItem(MEM, JSON.stringify(m)); }
    function started(id) { return +String(id).slice(1) || 0; }

    async function once() {
      var c = cloud(); if (!c || !o.phone) return; var m = mem(c), n = 0, id;
      Object.keys(m.items).forEach(function (k) { var r = c.rounds[k]; if (!r || r.card !== m.items[k].card) { delete m.items[k]; n++; } }); if (n) { there = null; keep(m); }   // the round was deleted; if it comes back, its track goes up again
      var rs = {}, ids = await o.phone.ids(); ((read(DATA) || {}).rounds || []).forEach(function (r) { if (r) rs[r.id] = r; });
      for (id of ids) {
        if (!o.go()) return; var r = rs[id], b = c.rounds[id], i = m.items[id], late = now() - started(id) > LONG;
        if (bad[id] || !r || !b || !b.rev || c.review[id] || !(r.complete || late)) continue;
        if (!there) there = await api.list();   // once per start of the app, so a track that got lost in the account is noticed
        var t = there[b.card]; if (i && i.done && t) continue;
        var text = await o.phone.read(id); if (!text) continue; var mark = print(text);
        if (t && (t.mark === mark || t.size >= text.length)) { m.items[id] = { card: b.card, mark: t.mark, done: late }; keep(m); continue; }   // a track only ever grows. Plain ASCII: length = bytes
        if (!o.go()) return;
        try { await api.put({ card_id: b.card, owner: o.user, mark: mark, data: text }); } catch (e) { if (!(e.status >= 400 && e.status < 500) || e.status === 401 || e.status === 408 || e.status === 429 || /jwt|token/i.test(e.message)) throw e; bad[id] = String(e.message || e.status).slice(0, 60); continue; }
        there[b.card] = { mark: mark, size: text.length }; m.items[id] = { card: b.card, mark: mark, done: late }; keep(m);
      }
    }
    // Errors (no signal) reach the caller, the next run picks up where it stopped
    this.run = function () { if (!busy) busy = once().finally(function () { busy = null; }); return busy; };
    // the text of one round: from the phone, unless the account has the longer one
    this.get = async function (id) {
      var c = cloud(), b = c && c.rounds[id], i = c && mem(c).items[id], text = o.phone ? await o.phone.read(id) : null; if (text && (!i || i.mark === print(text))) return text;
      return (b && b.rev ? await api.load(b.card) : null) || text || null;
    };
    this.status = function () { var c = cloud(), k = Object.keys(bad); return { saved: c ? Object.keys(mem(c).items).length : 0, bad: k.length, why: k.length ? bad[k[0]] : '' }; };
  }

  // the recorder of this phone, null where there is none
  function phone() {
    var C = root.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieTrack') && C.Plugins && C.Plugins.KeddieTrack; if (!own) return null;
    return { ids: function () { return own.state({}).then(function (a) { return (a && a.kept) || []; }); }, read: function (id) { return /^l\d{1,18}$/.test(id) ? own.read({ round: id }).then(function (a) { return (a && a.tracks && a.tracks[id]) || null; }) : Promise.resolve(null); } };
  }

  // the cloud's side. token() returns the current sign-in, or a promise of it
  function rest_(o) {
    async function call(method, path, body, prefer) {
      var r = await (o.fetch || fetch)(o.url + '/rest/v1/' + path, { method: method, headers: Object.assign({ apikey: o.key, Authorization: 'Bearer ' + await o.token(), 'Content-Type': 'application/json' }, prefer ? { Prefer: prefer } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
      var t = await r.text(), j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok) { var e = new Error((j && j.message) || 'http ' + r.status); e.status = r.status; e.code = j && j.code; throw e; } return j;
    }
    var q = encodeURIComponent;
    return {
      list: async function () { var out = {}, page, n = 500, at = 0; do { page = await call('GET', 'tracks?select=card_id,mark,size&owner=eq.' + q(o.user) + '&order=card_id&limit=' + n + '&offset=' + at); page.forEach(function (x) { out[x.card_id] = x; }); at += n; } while (page.length === n); return out; },
      load: async function (card) { var x = await call('GET', 'tracks?select=data&card_id=eq.' + q(card)); return x[0] ? x[0].data : null; },
      put: function (row) { return call('POST', 'tracks?on_conflict=card_id', row, 'resolution=merge-duplicates,return=minimal'); }
    };
  }
  var out = { Tracks: Tracks, rest: rest_, phone: phone, print: print };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.keddieTracksCloud = out;
})(typeof window === 'undefined' ? globalThis : window);
