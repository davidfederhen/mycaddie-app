/* Keddie cloud saving, photos: keeps the photos on this phone and in the account the same. Runs after cloud.js, one photo at a time, so scores always go first.
   Tables and rules: cloud/002_photos.sql. On the phone photos stay where they were (PHOTO STORE in dcapp.js):
     mycaddie.pics.<round> = { list: [{ id, src, at, hole, crop }], cover } · mycaddie.roundPhoto.<round> = scorecard · mycaddie.photo, mycaddie.photoOrig = profile

   Safety rules:
     - Nothing happens before the player said yes in cloud.js, and a round's photos wait until the round itself is saved.
     - A photo is deleted in the account only if it was seen to disappear while the app was open, at most two at a time. Everything else (storage cleared by
       the phone, reset, test data opened) counts as lost, and the photo comes back from the account.
     - A screen that deletes several photos at once says so with keddiePhotos.deleted([...]), so they aren't taken for lost.
     - The first time a phone and an account meet with different pictures in the same place (scorecard, profile), both keep their own.
     - One photo that can't be saved never stops the others. */
(function (root) {
  var MEM = 'keddie.cloud.photos', ROUNDS = 'keddie.cloud', DATA = 'mycaddie.data', PICS = 'mycaddie.pics.', CARD = 'mycaddie.roundPhoto.', ME = 'mycaddie.photo', ORIG = 'mycaddie.photoOrig', GONE = 'keddie.photosDeleted';
  // keys = ['<round id>/<photo id>', '<round id>/scorecard']. Works without signal and signed out too: the list waits in storage until the account hears of it
  function deleted(keys) { var a = []; try { a = JSON.parse(localStorage.getItem(GONE) || '[]'); } catch (e) {} localStorage.setItem(GONE, JSON.stringify(a.concat(keys).slice(-2000))); }

  function print(s) { var a = 0xdeadbeef, b = 0x41c6ce57, i, c; for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return s.length + '.' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
  function sorted(v) { if (Array.isArray(v)) return v.map(sorted); if (v && typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function (k) { if (v[k] !== undefined) o[k] = sorted(v[k]); }); return o; } return v; }
  function same(a, b) { return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)); }
  function isPicture(u) { return typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(u); }
  function bytes(u) { var s = atob(u.slice(u.indexOf(',') + 1)), n = s.length, b = new Uint8Array(n), i; for (i = 0; i < n; i++) b[i] = s.charCodeAt(i); return { type: u.slice(5, u.indexOf(';')), body: b }; }
  function toUrl(b, type) { var s = '', i; for (i = 0; i < b.length; i += 24573) s += btoa(String.fromCharCode.apply(null, b.subarray(i, i + 24573))); return 'data:' + type + ';base64,' + s; }   // 24573 is divisible by 3, so the pieces fit together

  // o: ls, api (see rest below), user, uuid(), now(), ready (promise: the photo store has loaded), go() = may go on, calm() = may photos be put into the open screen now, onApply(), wiped() = the phone was just cleared and cloud.js hasn't started over yet
  function Photos(o) {
    var ls = o.ls, api = o.api, now = o.now || Date.now, busy = null, again = false, self = this, seen = null, cache = {}, bad = {}, loaded = false, m = null, ids = { raw: null, list: [] };
    function read(k, d) { try { var v = JSON.parse(ls.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
    function mem() { if (!m) { m = read(MEM, null); if (!m || m.user !== o.user) m = { user: o.user, since: null, items: {}, trash: [] }; } return m; }
    function keep() { ls.setItem(MEM, JSON.stringify(mem())); }
    function cloud() { var c = read(ROUNDS, null); return c && c.user === o.user && c.ok && !c.held ? c : null; }
    function rounds() { var raw = ls.getItem(DATA) || ''; if (raw !== ids.raw) { ids.raw = raw; ids.list = (read(DATA, {}).rounds || []).filter(function (r) { return r && r.id != null && r.date && !/^r\d+$/.test(String(r.id)); }).map(function (r) { return String(r.id); }); } return ids.list; }

    // what one storage key holds, as { name: { mark, data } }. Pictures are read again only when the key changed, and never kept here
    function inside(key, take) {
      var raw = ls.getItem(key), c = cache[key]; if (c && c.raw === raw) return c.out; var out = {};
      if (raw) try { take(raw, function (name, src, data) { if (isPicture(src)) out[name] = { mark: print(src), data: data }; }); } catch (e) {}
      cache[key] = { raw: raw, out: out }; return out;
    }
    function pics(id) { return inside(PICS + id, function (raw, add) { var P = JSON.parse(raw); (P.list || []).forEach(function (p) { if (!p || !p.id) return; var d = {}; Object.keys(p).forEach(function (k) { if (k !== 'id' && k !== 'src') d[k] = p[k]; }); if (P.cover === p.id) d.cover = true; add(String(p.id), p.src, d); }); }); }
    function card(id) { return inside(CARD + id, function (raw, add) { add('scorecard', raw, {}); }); }
    function mine() { return Object.assign({}, inside(ME, function (raw, add) { add('profile', raw, {}); }), inside(ORIG, function (raw, add) { var x = JSON.parse(raw); add('original', x.src, { rect: x.rect, of: x.of }); })); }
    function of(rid) { return rid === 'me' ? mine() : Object.assign({}, pics(rid), card(rid)); }
    function all() { var out = {}; ['me'].concat(rounds()).forEach(function (rid) { var x = of(rid); Object.keys(x).forEach(function (n) { out[rid + '/' + n] = x[n]; }); }); return out; }
    function split(k) { var i = k.lastIndexOf('/'); return [k.slice(0, i), k.slice(i + 1)]; }
    function picture(k) { var s = split(k), P; if (s[0] === 'me') return s[1] === 'profile' ? ls.getItem(ME) : (read(ORIG, {}).src || ''); if (s[1] === 'scorecard') return ls.getItem(CARD + s[0]) || ''; P = read(PICS + s[0], {}); return ((P.list || []).find(function (p) { return p && String(p.id) === s[1]; }) || {}).src || ''; }

    // put a photo (or only its details, src = null) on the phone, or take it off (data = null)
    function put(k, src, data) {
      var s = split(k), key, P, i;
      if (s[0] === 'me') { key = s[1] === 'profile' ? ME : ORIG; if (!data) ls.removeItem(key); else if (key === ME) { if (src) ls.setItem(ME, src); } else ls.setItem(ORIG, JSON.stringify({ src: src || picture(k), rect: data.rect, of: data.of })); }
      else if (s[1] === 'scorecard') { key = CARD + s[0]; if (!data) ls.removeItem(key); else if (src) ls.setItem(key, src); }
      else {
        key = PICS + s[0]; P = read(key, null) || { list: [], cover: null }; P.list = P.list || []; i = P.list.findIndex(function (p) { return p && String(p.id) === s[1]; });
        if (!data) { if (i >= 0) P.list.splice(i, 1); if (P.cover === s[1]) P.cover = null; }
        else { var p = Object.assign({ id: s[1], src: src || (P.list[i] || {}).src }, data); delete p.cover; if (i >= 0) P.list[i] = p; else P.list.push(p); P.list.sort(function (a, b) { return (a.at || 0) - (b.at || 0); }); if (data.cover) P.cover = s[1]; else if (P.cover === s[1]) P.cover = null; }
        if (P.list.length) ls.setItem(key, JSON.stringify(P)); else ls.removeItem(key);
      }
      if (seen) { if (data) seen[k] = 1; else delete seen[k]; } if (o.onApply) o.onApply(s[0]);
    }

    // cloud.js started over because the phone was cleared: forget what was here, so nothing counts as deleted and everything is fetched again
    function follow(c) { var x = mem(), n = c.clears || 0; if ((x.clears || 0) === n) return; Object.keys(x.items).forEach(function (k) { if (x.items[k].next) x.trash.push(x.items[k].next.file); delete x.items[k]; }); x.since = null; x.clears = n; seen = null; keep(); }
    function ready(c, rid) { return rid === 'me' || !!(c.rounds[rid] && c.rounds[rid].rev && !c.review[rid]); }   // its round is in the account

    // call it every few seconds while the app is open: notices deleted photos. True = something is different from what the account has
    this.look = function () {
      var c = loaded && cloud(); if (!c || (o.wiped && o.wiped())) return false; follow(c); var x = all(), it = mem().items, n = {}, gone = [], back = false, diff = false, rs = rounds(), was = Object.keys(it).some(function (k) { return k.slice(0, 3) !== 'me/'; });
      Object.keys(x).forEach(function (k) { n[k] = 1; var i = it[k]; if (i && i.del) { delete i.del; back = true; } if (!bad[k] && ready(c, split(k)[0]) && (!i || !i.rev || i.mark !== x[k].mark || !same(i.data, x[k].data))) diff = true; });
      var told = read(GONE, []), meant = 0; if (told.length) { told.forEach(function (k) { if (!n[k] && it[k] && !it[k].del) { it[k].del = now(); meant++; back = true; } if (seen) delete seen[k]; }); ls.removeItem(GONE); }
      if (seen) Object.keys(seen).forEach(function (k) { if (!n[k] && it[k]) gone.push(k); });
      if (gone.length && gone.length <= 2 && (rs.length || !was)) gone.filter(function (k) { var r = split(k)[0]; return r === 'me' || rs.indexOf(r) >= 0; }).forEach(function (k) { it[k].del = now(); back = true; });
      seen = n; if (back) keep(); return diff || meant > 0 || gone.length > 0;
    };
    // for "12 of 40 photos saved"
    this.status = function () { if (!loaded || !cloud()) return { here: 0, saved: 0, bad: 0 }; var x = all(), it = mem().items, ks = Object.keys(x).filter(function (k) { return k !== 'me/original'; }); return { here: ks.length, saved: ks.filter(function (k) { return it[k] && it[k].rev && it[k].mark === x[k].mark; }).length, bad: Object.keys(bad).length }; };

    async function trash(file) { mem().trash.push(file); keep(); }
    async function empty() { var t = mem().trash; while (t.length) { if (!o.go()) return; await api.drop(t[0]); t.shift(); keep(); } }

    async function send(k, h, c) {
      var s = split(k), it = mem().items[k], rid = s[0], src, b, row, got;
      if (!it) it = mem().items[k] = { id: o.uuid(), rev: 0 };
      if (it.mark !== h.mark || !it.rev) {
        src = picture(k); if (!isPicture(src) || print(src) !== h.mark) { again = true; return; }   // changed just now
        b = bytes(src); if (!it.next || it.next.mark !== h.mark) { if (it.next) trash(it.next.file); it.next = { mark: h.mark, file: o.user + '/' + o.uuid() + '.' + (b.type === 'image/jpeg' ? 'jpg' : b.type.slice(6)), type: b.type, size: b.body.length }; keep(); }   // remembered before the first byte leaves, so it can be repeated
        await api.upload(it.next.file, b.type, b.body);
      }
      if (it.next && it.next.mark !== h.mark) { trash(it.next.file); delete it.next; }   // changed and changed back
      row = Object.assign({ data: h.data, deleted_at: null }, it.next ? { file: it.next.file, type: it.next.type, size: it.next.size, mark: h.mark } : {});
      if (!it.rev) {
        var first = Object.assign({ id: it.id, owner: o.user, card_id: rid === 'me' ? null : c.rounds[rid].card, name: s[1] }, row); delete first.deleted_at; got = await api.add(first);
        if (got.mark === h.mark && same(got.data, h.data) && !got.deleted_at) { if (it.next && got.file !== it.next.file) trash(it.next.file); }
        else { it.id = got.id; it.rev = got.rev; it.file = got.file; it.mark = got.deleted_at ? '' : got.mark; it.data = got.data; again = true; keep(); return; }   // the place was taken (a photo deleted before, or another phone): send as a change
        it.id = got.id; it.file = got.file;
      } else {
        got = await api.set(it.id, it.rev, row); if (!got) { mem().since = null; again = true; return; }   // another phone was faster
        if (it.next) { if (it.file && it.file !== it.next.file) trash(it.file); it.file = it.next.file; }
      }
      it.rev = got.rev; it.mark = h.mark; it.data = h.data; delete it.next; delete it.del; keep();
    }

    async function once() {
      var c = cloud(), it = mem().items, x, by = {}, want = [], k; if (!c || (o.wiped && o.wiped())) { self.left = false; return; } follow(c);
      Object.keys(c.rounds).forEach(function (rid) { by[c.rounds[rid].card] = rid; });
      // 1. what is new in the account
      var rows = await api.pull(m.since), last = m.since, hold = null; self.look(); x = all();
      rows.forEach(function (r) {
        var rid = r.card_id ? by[r.card_id] : 'me', k = rid + '/' + r.name, i = it[k], h = x[k]; if (!last || r.changed_at > last) last = r.changed_at;
        if (!rid || (rid !== 'me' && rounds().indexOf(rid) < 0)) { if (!r.deleted_at && (!hold || r.changed_at < hold)) hold = r.changed_at; return; }   // its round isn't on this phone (yet): look again next time
        if (i && i.rev >= r.rev) return;
        var moved = h && i && i.rev && (i.mark !== h.mark || !same(i.data, h.data)), base = { id: r.id, rev: r.rev, file: r.file, mark: r.mark, data: r.data };
        if (i && i.next) { if (i.next.file === r.file) { if (i.file && i.file !== r.file) trash(i.file); it[k] = base; return; } base.next = i.next; }   // our own save arrived, only the answer got lost
        if (r.deleted_at) { if (!h) { if (base.next) trash(base.next.file); if (i && i.del) trash(r.file); delete it[k]; } else if (i && i.rev && !moved) { put(k, null, null); delete it[k]; } else it[k] = Object.assign(base, { mark: '' }); return; }
        if (i && i.del) { it[k] = Object.assign(base, { del: i.del }); return; }
        if (!h) { it[k] = base; return; }                                                       // fetched below
        if (h.mark === r.mark) { it[k] = base; if (!moved && !same(h.data, r.data)) put(k, null, r.data); return; }
        if (!i || !i.rev) { it[k] = Object.assign(base, { mark: h.mark, data: h.data, own: true }); return; }   // first meeting, two different pictures: both stay
        if (moved) { it[k] = base; return; }                                                    // changed on both: the one here goes up
        it[k] = Object.assign(base, { get: true });
      });
      m.since = hold && hold < last ? hold : last; keep();
      // 2. deleted here, or its round is gone
      for (k of Object.keys(it)) {
        if (!o.go()) return; var rid = split(k)[0], lost = rid !== 'me' && !c.rounds[rid] && rounds().indexOf(rid) < 0; if (!lost && !it[k].del) continue;
        if (it[k].rev) { var d = await api.set(it[k].id, it[k].rev, { deleted_at: new Date(now()).toISOString() }); if (d) trash(it[k].file); else if (!lost) { m.since = null; again = true; continue; } }
        if (it[k].next) trash(it[k].next.file); delete it[k]; keep(); if (lost && ls.getItem((split(k)[1] === 'scorecard' ? CARD : PICS) + rid)) put(k, null, null);
      }
      // 3. photos that are only here or changed here; newest rounds first
      x = all();
      for (k of Object.keys(x)) {
        if (!o.go()) return; var r0 = split(k)[0], i = it[k], h = x[k]; if (bad[k] || (i && (i.get || i.del)) || (i && i.rev && i.mark === h.mark && same(i.data, h.data)) || !ready(c, r0)) continue;
        try { await send(k, h, c); } catch (e) { if (!(e.status >= 400 && e.status < 500) || e.status === 401 || e.status === 408 || e.status === 429 || /jwt|token/i.test(e.message)) throw e; bad[k] = String(e.message || e.status).slice(0, 60); }
      }
      // 4. photos that are only in the account
      x = all(); for (k of Object.keys(it)) if (it[k].rev && !it[k].del && (!x[k] || it[k].get) && !bad[k] && (split(k)[0] === 'me' || rounds().indexOf(split(k)[0]) >= 0)) want.push(k);
      for (k of want) {
        if (!o.go()) return; var w = it[k], f; try { f = await api.load(w.file); } catch (e) { if (e.status === 404) { bad[k] = 'missing file'; m.since = null; continue; } throw e; }
        for (var t = 0; !o.calm(); t++) { if (t > 20 || !o.go()) { await empty(); return; } await new Promise(function (ok) { setTimeout(ok, 500); }); }   // a sheet is open on the round: later
        self.look(); var cur = all()[k]; if (it[k] !== w || w.del || (cur && !w.get)) continue; if (cur && w.get && w.own) continue;
        put(k, toUrl(f.body, f.type), w.data); delete w.get; w.mark = all()[k] ? all()[k].mark : w.mark; keep();
      }
      await empty(); if (o.go()) self.left = false;
    }
    // left = the last run was interrupted, something remains
    // one run at a time. Errors (no signal) reach the caller, the next run picks up where it stopped
    this.run = function () { if (busy) { again = true; return busy; } busy = (async function () { try {
      if (!loaded) { await o.ready; for (var rid of rounds()) { of(rid); await new Promise(function (ok) { setTimeout(ok, 0); }); } loaded = true; }   // reading every photo once takes a moment, so in small steps
      for (var i = 0; i < 4; i++) { again = false; self.left = true; await once(); if (!again || !o.go()) break; } return self.status(); } finally { busy = null; } })(); return busy; };
  }

  // the cloud's side. The table over /rest/v1, the files over /storage/v1. token() returns the current sign-in, or a promise of it
  function rest_(o) {
    async function call(method, path, body, head) {
      var r = await (o.fetch || fetch)(o.url + path, { method: method, signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(90000) : undefined, headers: Object.assign({ apikey: o.key, Authorization: 'Bearer ' + await o.token() }, head), body: body });
      if (r.ok) return r; var j = null; try { j = JSON.parse(await r.text()); } catch (e) {}
      var e = new Error((j && (j.message || j.error)) || 'http ' + r.status); e.status = +(j && j.statusCode) || r.status; e.code = j && (j.code || j.error); throw e;   // Storage answers 400 and puts the real status into the text
    }
    async function json(method, path, body, prefer) { var r = await call(method, '/rest/v1/' + path, body === undefined ? undefined : JSON.stringify(body), Object.assign({ 'Content-Type': 'application/json' }, prefer ? { Prefer: 'return=representation' } : {})), t = await r.text(); return t ? JSON.parse(t) : null; }
    var q = encodeURIComponent, cols = 'id,card_id,name,file,mark,data,rev,changed_at,deleted_at';
    return {
      pull: async function (since) { var out = [], page, n = 500; do { page = await json('GET', 'photos?select=' + cols + '&owner=eq.' + q(o.user) + (since ? '&changed_at=gte.' + q(new Date(Date.parse(since) - 60000).toISOString()) : '') + '&order=changed_at,id&limit=' + n + '&offset=' + out.length); out = out.concat(page); } while (page.length === n); return out; },
      add: async function (row) { try { return (await json('POST', 'photos?select=' + cols, row, true))[0]; } catch (e) { if (e.code !== '23505') throw e; return (await json('GET', 'photos?select=' + cols + '&owner=eq.' + q(row.owner) + '&name=eq.' + q(row.name) + '&card_id=' + (row.card_id ? 'eq.' + q(row.card_id) : 'is.null')))[0]; } },
      set: async function (id, rev, p) { return (await json('PATCH', 'photos?select=' + cols + '&id=eq.' + q(id) + '&rev=eq.' + rev, p, true))[0] || null; },
      upload: async function (file, type, body) { try { await call('POST', '/storage/v1/object/photos/' + file, body, { 'Content-Type': type, 'x-upsert': 'false', 'Cache-Control': 'max-age=31536000' }); } catch (e) { if (e.status !== 409 && !/duplicate|already exists/i.test(e.code + ' ' + e.message)) throw e; } },   // already there: sent before, only the answer got lost
      load: async function (file) { var r = await call('GET', '/storage/v1/object/authenticated/photos/' + file); return { type: (r.headers.get('content-type') || 'image/jpeg').split(';')[0], body: new Uint8Array(await r.arrayBuffer()) }; },
      drop: async function (file) { try { await call('DELETE', '/storage/v1/object/photos/' + file); } catch (e) { if (e.status !== 404 && !/not.?found/i.test(e.code + ' ' + e.message)) throw e; } },
      // for deleting the account: takes every file of this account, also ones no photo points to
      clear: async function () {
        for (var i = 0; i < 200; i++) {
          var r = await call('POST', '/storage/v1/object/list/photos', JSON.stringify({ prefix: o.user, limit: 500, offset: 0, sortBy: { column: 'name', order: 'asc' } }), { 'Content-Type': 'application/json' }), names = (await r.json()).map(function (f) { return o.user + '/' + f.name; });
          if (!names.length) return; await call('DELETE', '/storage/v1/object/photos', JSON.stringify({ prefixes: names }), { 'Content-Type': 'application/json' });
        }
        throw new Error('photos stay');
      }
    };
  }
  // after a reset of phone and account: nothing is remembered, the pictures of before are deleted one by one with the next runs
  function forget(ls, user, files, clears) { ls.setItem(MEM, JSON.stringify({ user: user, since: null, items: {}, trash: files, clears: clears })); }
  var out = { Photos: Photos, forget: forget, deleted: deleted, rest: rest_, print: print };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.keddiePhotos = out;
})(typeof window === 'undefined' ? globalThis : window);
