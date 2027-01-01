/* One phone, two accounts (2027-01-01). When somebody else signs in on this phone, everything of the player before is put away here, and comes back at their next sign-in.
   Nothing is deleted and nothing mixed, also rounds that weren't saved yet. account.js calls this between the sign-in and the first save.

   Own database "keddie-away", one entry per account: { at, keys: { localStorage key: text } }, photos included (dcapp.js answers localStorage's calls for them).
   Order: 1. put away and wait until it is really stored, 2. LOCK says "moving", 3. clear the phone and bring out the other player's things, 4. LOCK without "moving".
   Stopped before 2: nothing happened. Stopped after 2: finish() does 3 again, every part of it can be repeated. */
(function () {
  var LOCK = 'keddie.locked', DB = 'keddie-away', ST = 'who', ls = window.localStorage;
  // belongs to the phone, not to a player: sizes of the screen and keyboard, test tools, downloaded maps
  var PHONE = /^mycaddie\.(insetTop|kbpre|kbh\..*|rotfix|debug|clubMaps|room)$/, OURS = /^(mycaddie\..*|keddie\.(cloud(\..*)?|friends|partners|people|reactions|kept|wants|photosDeleted))$/;
  function keys() { var a = [], i; for (i = 0; i < ls.length; i++) { var k = ls.key(i); if (OURS.test(k) && !PHONE.test(k)) a.push(k); } return a; }
  function read(k) { try { return JSON.parse(ls.getItem(k) || 'null'); } catch (e) { return null; } }
  function run(mode, work) {
    return new Promise(function (ok, no) {
      var q = window.indexedDB.open(DB, 1); q.onupgradeneeded = function () { q.result.createObjectStore(ST); }; q.onerror = function () { no(q.error); }; q.onblocked = function () { no(new Error('blocked')); };
      q.onsuccess = function () { var d = q.result, t, r; try { t = d.transaction(ST, mode, { durability: 'strict' }); r = work(t.objectStore(ST)); } catch (e) { d.close(); no(e); return; }
        t.oncomplete = function () { d.close(); ok(r && r.result); }; t.onabort = t.onerror = function () { d.close(); no(t.error || new Error('aborted')); }; };
    });
  }
  function photos() { var P = window.keddiePics; return P ? Promise.resolve(P.whenReady).then(function () { return P.idle(); }) : Promise.resolve(); }

  // whose rounds are on this phone: who logged out here, else who saved here last. '' = nobody's yet
  function owner() { return (read(LOCK) || {}).user || (read('keddie.cloud') || {}).user || ''; }

  async function finish() {
    var l = read(LOCK); if (!l || !l.moving) return; var there = await run('readonly', function (o) { return o.get(l.user); }), box = (there && there.keys) || {};
    keys().forEach(function (k) { if (!(k in box)) ls.removeItem(k); });
    Object.keys(box).forEach(function (k) { ls.setItem(k, box[k]); });
    try { Object.keys(sessionStorage).forEach(function (k) { if (/^mycaddie\./.test(k)) sessionStorage.removeItem(k); }); } catch (e) {}
    await photos(); ls.setItem(LOCK, JSON.stringify({ user: l.user, via: l.via, at: l.at }));
    await run('readwrite', function (o) { return o.delete(l.user); }).catch(function () {});   // left behind = old, and overwritten next time
  }
  // after a sign-in, before anything is saved. true = this phone now shows another player's things (or none)
  async function arrive(user, via) {
    await photos(); await finish(); var was = owner(); if (!was || was === user) return false;
    var all = {}; keys().forEach(function (k) { var v = ls.getItem(k); if (v != null) all[k] = v; });
    await run('readwrite', function (o) { return o.put({ at: Date.now(), keys: all }, was); });
    ls.setItem(LOCK, JSON.stringify({ user: user, via: via || '', at: Date.now(), moving: true })); await finish(); return true;
  }
  window.keddieAway = { arrive: arrive, owner: owner };
})();
