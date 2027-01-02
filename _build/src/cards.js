/* Keddie cards by link: handing a scorecard to the player it belongs to (window.keddieCards). Server side and rules: cloud/007_claiming.sql, the page behind the link: links-worker/site/card.html.
   SENDER (Partner Scorecards in My Round and the round summary):
     can(round)      '' = a link can be made · 'signin' = signed out · 'sync' = the rounds aren't saved online yet · 'theirs' = the round came from somebody else
     link(o)         o: { round: id, player, holes: [{ h: hole number, score, par }], sent: what link() gave last time }. Promise of { id, url } for the partner's "sent"; the same link again shows the corrected card.
                     Fails with message 'saved' (the player has it, nobody else can change it any more) or 'offline'
     state(sent)     'open' | 'saved' | 'gone' (not theirs, or 90 days over) | '' (not known yet)
     text(o)         the message that goes with the link
   PLAYER: https://keddie.app/c/<token> shows the card; "Claim my scorecard" opens the web app with #card=<token>. Kept here through signing in, then claimed; the round opens as soon as it is there. A link for all rounds of a person (011_people.sql) has the same address and goes to people.js.
   Event "keddie-cards" on window = something changed. */
(function () {
  var A = window.keddieAccount, DATA = 'mycaddie.data', CLOUD = 'keddie.cloud', COME = 'keddie.card', KEPT = 'keddie.kept', HOME = 'https://keddie.app/c/', MONTH = 30 * 864e5;
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function tell() { window.dispatchEvent(new CustomEvent('keddie-cards')); }
  function rounds() { return (read(DATA) || {}).rounds || []; }
  function round(id) { return rounds().find(function (r) { return r && String(r.id) === String(id); }); }
  function saved(id) { var m = read(CLOUD), b = m && m.user === A.user() && (m.rounds || {})[id]; return b && b.rev ? b : null; }

  // ---- sender
  function can(id) { var u = A.user(), m = read(CLOUD), b = u && saved(id); return !u ? 'signin' : b && !b.mine ? 'theirs' : !m || m.user !== u || !m.ok ? 'sync' : ''; }
  // only what the player should start with: no notes, no handicap, nothing about the sender
  function cardOf(r, o) {
    var n = (r.holes || []).length, st = r.start || 0, d = { complete: true, manual: true, holes: [], linkPars: [] }, sum = 0, par = 0, i;
    for (i = 0; i < n; i++) { d.holes.push({ score: null, putts: null, fw: null }); d.linkPars.push(null); }
    o.holes.forEach(function (x) { var k = x.h - 1 - (n > 9 ? 0 : st); if (k < 0 || k >= n) return; d.holes[k] = { score: x.score, putts: typeof x.putts === 'number' ? x.putts : null, fw: null, saved: true }; if (x.pickup) d.holes[k].pickup = true; d.linkPars[k] = x.par; sum += x.score || 0; par += x.par || 0; });
    d.total = sum; d.par = par; ['start', 'from', 'pars', 'kind'].forEach(function (k) { if (r[k] != null) d[k] = r[k]; }); return d;
  }
  async function link(o) {
    var why = can(o.round), r = round(o.round); if (why || !r) throw new Error(why || 'no_round');
    try {
      if (!saved(o.round)) { await A.run(); if (!saved(o.round)) throw new Error('sync'); }
      var a = await A.rpc('hand_card', { round: saved(o.round).round, player: String(o.player || '').slice(0, 80), data: cardOf(r, o), card: (o.sent && o.sent.id) || null });
      var k = kept(); k.cards[a.id] = 'open'; keep(k); return { id: a.id, url: a.token ? HOME + a.token : o.sent.url };
    } catch (e) { if (/card_saved/.test(e.message)) { look(true); throw new Error('saved'); } if (navigator.onLine === false || e instanceof TypeError) throw new Error('offline'); throw e; }
  }
  function kept() { var k = read(KEPT); return k && k.user === A.user() ? k : { user: A.user(), at: 0, cards: {} }; }
  function keep(k) { var v = JSON.stringify(k), was = localStorage.getItem(KEPT); localStorage.setItem(KEPT, v); if (v !== was) tell(); }
  function state(sent) { if (!sent || !A.user()) return ''; var k = kept(); return k.cards[sent.id] || (k.at > (sent.at || 0) && k.at ? 'gone' : ''); }
  var looked = 0;
  function look(now) { if (!A.user() || document.hidden || (!now && Date.now() - looked < 1e5) || !rounds().some(function (r) { return r && (r.partners || []).some(function (p) { return p && p.sent; }); })) return; looked = Date.now();
    A.rpc('kept_cards', {}).then(function (c) { var k = kept(); k.cards = c || {}; k.at = Date.now(); keep(k); }, function () { looked = 0; }); }
  function text(o) { return 'I kept the card. You keep the story. Your round' + (o.course ? ' at ' + o.course : '') + ': ' + o.url; }

  // ---- player
  function coming() { var c = read(COME); if (c && Date.now() - c.at < MONTH) return c; if (c) localStorage.removeItem(COME); return null; }
  function came(t) { if (!/^[A-Za-z0-9]{20,64}$/.test(t || '')) return false; localStorage.setItem(COME, JSON.stringify({ token: t, at: Date.now() })); next = 0; return true; }
  var next = 0, busy = false;
  function fromAddress() { var t = new URLSearchParams(location.hash.slice(1)).get('card'); if (!t) return false; history.replaceState(null, '', location.pathname + location.search); return came(t); }
  if (fromAddress() && !A.user() && window.DC_APP) window.DC_APP.start = 'SignIn';
  window.addEventListener('hashchange', function () { if (fromAddress() && !A.user() && window.DCApp) window.DCApp.go('SignIn'); });
  function tick() {
    var c = coming(), at = window.DCApp && window.DCApp.activeName && window.DCApp.activeName(); if (!c || busy || !A.user() || !at || Date.now() < next) return;
    if (!c.id) {
      busy = true; var P = window.keddiePeople; (P ? A.rpc('open_link', { token: c.token }) : Promise.resolve(false)).then(function (x) { if (x) { localStorage.removeItem(COME); P.came(); return null; } return A.rpc('claim_card', { token: c.token }); }).then(function (id) { if (!id) return; localStorage.setItem(COME, JSON.stringify({ id: id, at: Date.now() })); A.run(); }, function (e) {
        var m = String(e && e.message || ''); if (!/link_not_valid|already|own_link/.test(m)) { next = Date.now() + 8000; return; }   // no signal: again later
        localStorage.removeItem(COME); A.toast(/own_link/.test(m) ? 'This link is for your playing partner' : /already_in_round/.test(m) ? 'You already have this round' : 'This card is no longer here. Ask for a new link', 'warn');
      }).finally(function () { busy = false; }); return;
    }
    // claimed: the round comes with the next sync. Never over a round, a sheet or somebody typing
    var el = document.activeElement, id = 'c' + c.id; if (!round(id)) { next = Date.now() + 1500; A.run(); return; }
    if (A.naming() || /^(SignIn|CreateAccount|RoundHole|StartRound)$/.test(at) || document.querySelector('[data-account] [role=dialog]') || (el && el.tagName === 'INPUT')) return;
    localStorage.removeItem(COME); localStorage.setItem('mycaddie.openRound', id); localStorage.setItem('mycaddie.roundFrom', 'Main.dc.html'); window.DCApp.go('RoundRecord'); A.toast('It’s yours now. Check the scores, then sign it');
  }
  setInterval(tick, 700); setInterval(look, 12e4); setTimeout(look, 4000); document.addEventListener('visibilitychange', function () { look(); }); window.addEventListener('keddie-account', function () { if (!A.user()) localStorage.removeItem(KEPT); });
  window.keddieCards = { can: can, link: link, state: state, text: text, came: came, refresh: function () { look(true); } };
})();
