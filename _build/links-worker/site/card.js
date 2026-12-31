// keddie.app/c/<token>: a scorecard somebody kept for you. Database side: cloud/007_claiming.sql. Everything from the server goes in as text, never as HTML.
(function () {
  var API = 'https://elldqzwzjctpetytonwq.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_2rMJoXpTZQ-w8Y33Dr2TKw_Y-WgE8Ra', APP = 'https://app.keddie.app/';
  var box = document.getElementById('card'), token = (/^\/c\/([A-Za-z0-9]{20,64})\/?$/.exec(location.pathname) || [])[1];
  async function ask(name) { var r = await fetch(API + name, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token }) }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function put() { box.replaceChildren.apply(box, arguments); }
  function sign(v) { return v > 0 ? '+' + v : v === 0 ? 'E' : '−' + -v; }
  function button(text, fn) { var b = el('button', 'cta', text); b.type = 'button'; b.onclick = fn; return b; }
  function gone() { put(el('h1', '', 'This card has moved on.'), el('p', 'lead', 'It’s been saved already, or the link has run out. Ask the player who sent it for a new one.')); }
  function offline() { put(el('h1', '', 'No signal out here.'), el('p', 'lead', 'Your card is safe. Try again in a moment.'), button('Try again', load)); }

  // the line below the card: the best thing that happened. Never about a bad hole
  function moment(hs) {
    var par = hs.filter(function (h) { return h.d != null; }), best = par.slice().sort(function (a, b) { return a.d - b.d; })[0], pars = par.filter(function (h) { return h.d === 0; });
    if (hs.some(function (h) { return h.s === 1; })) return 'An ace. A paper card won’t do.';
    if (best && best.d <= -2) return 'That eagle on ' + best.no + ' deserves better than a paper card.';
    var b = par.filter(function (h) { return h.d === -1; }); if (b.length > 1) return b.length + ' birdies deserve better than a paper card.';
    if (b.length) return 'That birdie on ' + b[0].no + ' deserves better than a paper card.';
    if (pars.length) return 'That par on ' + pars[pars.length - 1].no + ' deserves better than a paper card.';
    return 'A day out there deserves better than a paper card.';
  }
  function table(hs, label) {
    var t = el('table', 'score'), rows = [['Hole', 'no'], ['Par', 'p'], ['Score', 's']].map(function (x) { var r = el('tr'), h = el('th', '', x[0]); h.scope = 'row'; r.append(h); hs.forEach(function (o) {
      var v = o[x[1]], c = el(x[1] === 'no' ? 'th' : 'td'); if (x[1] === 'no') c.scope = 'col'; if (x[1] === 's') c.append(el('span', o.d == null ? '' : o.d < 0 ? 'bi' : o.d === 0 ? '' : o.d === 1 ? 'bo' : 'do', v == null ? '–' : v)); else c.textContent = v == null ? '–' : v; r.append(c); });
      var sum = hs.reduce(function (a, o) { return a + (Number(o[x[1]]) || 0); }, 0); r.append(el(x[1] === 'no' ? 'th' : 'td', 'sum', x[1] === 'no' ? label : sum || '–')); return r; });
    var head = el('thead'), body = el('tbody'); head.append(rows[0]); body.append(rows[1], rows[2]); t.append(head, body); return t;
  }
  function show(c) {
    var n = (c.holes || []).length, st = n > 9 ? 0 : c.start || 0, by = c.by || 'Your playing partner';
    var hs = (c.holes || []).map(function (h, i) { var s = h && typeof h.score === 'number' ? h.score : null, p = c.pars && typeof c.pars[i] === 'number' ? c.pars[i] : null; return { no: i + 1 + st, s: s, p: p, d: s == null || p == null ? null : s - p }; });
    var got = hs.filter(function (h) { return h.s != null; }), total = got.reduce(function (a, h) { return a + h.s; }, 0), par = got.every(function (h) { return h.p != null; }) ? got.reduce(function (a, h) { return a + h.p; }, 0) : null;
    var day = ''; try { day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(c.day + 'T12:00:00Z')); } catch (e) {}
    var big = el('div', 'big', total); if (par != null) big.append(el('span', '', sign(total - par)));
    var where = el('p', 'where', [(c.course || {}).course || (c.course || {}).club, day].filter(Boolean).join(' · ')); where.append(el('br'), by + ' kept your card');
    var save = el('a', 'cta', 'Save to my rounds'); save.href = APP + '#card=' + token;
    var not = el('button', 'plain', 'This isn’t my card'); not.type = 'button'; not.onclick = function () { refuse(by, c); };
    put(el('h1', '', (c.player ? c.player + ', you' : 'You') + ' had yourself a round.'), where, big);
    if (n > 9) box.append(table(hs.slice(0, 9), 'Out'), table(hs.slice(9), 'In')); else box.append(table(hs, st ? 'In' : 'Out'));
    box.append(el('p', 'kick', moment(hs)), save, not, el('p', 'small', 'keddie keeps this card because ' + (c.by || 'somebody') + ' played with you. If you don’t save it, it’s deleted after 90 days.'));
  }
  // asks first: it can't be brought back from here
  function refuse(by, c) {
    var no = button('Delete this card', async function () { no.disabled = true; try { await ask('reject_card'); put(el('h1', '', 'Gone.'), el('p', 'lead', 'The card is deleted. If yours is still out there, ask for a new link.')); } catch (e) { no.disabled = false; no.textContent = 'Try again'; } }); no.className = 'cta dark';
    var back = el('button', 'plain', 'Go back'); back.type = 'button'; back.onclick = function () { show(c); };
    put(el('h1', '', 'Not your card?'), el('p', 'lead', 'We’ll delete it here. ' + by + ' can send the right one.'), no, back);
  }
  async function load() { if (!token) { gone(); return; } try { var c = await ask('card_by_link'); if (c) show(c); else gone(); } catch (e) { offline(); } }
  load();
})();
