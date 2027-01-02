// keddie.app/c/<token>: a scorecard somebody kept for you. Database side: cloud/007_claiming.sql (one card) and cloud/011_people.sql (all cards kept for one person). Everything from the server goes in as text, never as HTML.
(function () {
  var API = 'https://elldqzwzjctpetytonwq.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_2rMJoXpTZQ-w8Y33Dr2TKw_Y-WgE8Ra', APP = 'https://app.keddie.app/';
  var box = document.getElementById('card'), token = (/^\/c\/([A-Za-z0-9]{20,64})\/?$/.exec(location.pathname) || [])[1];
  async function ask(name) { var r = await fetch(API + name, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token }) }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }
  // the drawn landscape of the app's finished round (our own art: a real course picture would need rights for a public page)
  var ART = '<svg class="art" aria-hidden="true" viewBox="0 104 390 366" preserveAspectRatio="xMidYMax slice"><rect width="390" height="844" fill="#4A3531"></rect><circle cx="312" cy="230" r="74" fill="#F0457A"></circle><path d="M0 350 70 270 108 292 182 176 232 246 266 220 390 346V844H0Z" fill="#1C1714"></path><path d="M182 176 232 246 206 274 190 246 170 282 150 254 132 254Z" fill="#3A2E28"></path><path d="M0 362Q88 330 200 350T390 334V844H0Z" fill="#0F5B45"></path><path d="M390 372Q270 358 214 384T104 424 0 448V844H390Z" fill="#17805F"></path><path d="M0 520Q40 440 142 434T330 396 390 412V844H0Z" fill="#12304A"></path><path d="M132 468Q148 440 206 438T284 464Q278 488 220 492T132 468Z" fill="#E9D3A6"></path><path d="M144 464Q158 444 206 443T272 464Q264 482 218 485T144 464Z" fill="#5FB55A"></path><path d="M212 464V372" stroke="#FFFFFF" stroke-width="3"></path><path d="M213 373 248 387 213 401Z" fill="#F0457A"></path></svg>';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // the small pages (not your card, no signal) are plain white; pic() is the page with the picture on top
  function look(pic) { document.body.classList.toggle('pic', pic); document.querySelector('meta[name=theme-color]').content = pic ? '#33251F' : '#FFFFFF'; scrollTo(0, 0); }
  function put() { look(false); box.replaceChildren.apply(box, arguments); }
  function pic(top, sheet, claim) { var t = el('div', 'top'), s = el('div', 'sheet'), bar = el('div', 'bar'), a = el('a', 'cta', claim); t.innerHTML = ART; t.append.apply(t, top); s.append.apply(s, sheet); a.href = APP + '#card=' + token; bar.append(a); box.replaceChildren(t, s, bar); look(true); }
  function sign(v) { return v > 0 ? '+' + v : v === 0 ? 'E' : '−' + -v; }
  function button(text, fn) { var b = el('button', 'cta', text); b.type = 'button'; b.onclick = fn; return b; }
  function gone() { put(el('h1', '', 'This card has moved on.'), el('p', 'lead', 'It’s been claimed already, or the link has run out. Ask the player who sent it for a new one.')); }
  function offline() { put(el('h1', '', 'No signal out here.'), el('p', 'lead', 'Your card is safe. Try again in a moment.'), button('Try again', load)); }

  // the headline: the best thing that happened. Never about a bad hole
  function moment(hs) {
    var par = hs.filter(function (h) { return h.d != null; }), best = par.slice().sort(function (a, b) { return a.d - b.d; })[0], pars = par.filter(function (h) { return h.d === 0; });
    if (hs.some(function (h) { return h.s === 1; })) return 'An ace. A paper card won’t do.';
    if (best && best.d <= -2) return 'That eagle on\u00a0' + best.no + ' deserves better than a paper card.';
    var b = par.filter(function (h) { return h.d === -1; }); if (b.length > 1) return b.length + ' birdies deserve better than a paper card.';
    if (b.length) return 'That birdie on\u00a0' + b[0].no + ' deserves better than a paper card.';
    if (pars.length) return 'That par on\u00a0' + pars[pars.length - 1].no + ' deserves better than a paper card.';
    return 'A day out there deserves better than a paper card.';
  }
  function table(hs, label) {
    var t = el('table', 'score'), rows = [['Hole', 'no'], ['Par', 'p'], ['Score', 's']].map(function (x) { var r = el('tr'), h = el('th', '', x[0]); h.scope = 'row'; r.append(h); hs.forEach(function (o) {
      var v = o[x[1]], c = el(x[1] === 'no' ? 'th' : 'td'); if (x[1] === 'no') c.scope = 'col'; if (x[1] === 's') c.append(el('span', o.d == null ? '' : o.d < 0 ? 'bi' : o.d === 0 ? '' : o.d === 1 ? 'bo' : 'do', v == null ? '–' : v)); else c.textContent = v == null ? '–' : v; r.append(c); });
      var sum = hs.reduce(function (a, o) { return a + (Number(o[x[1]]) || 0); }, 0); r.append(el(x[1] === 'no' ? 'th' : 'td', 'sum', x[1] === 'no' ? label : sum || '–')); return r; });
    var head = el('thead'), body = el('tbody'); head.append(rows[0]); body.append(rows[1], rows[2]); t.append(head, body); return t;
  }
  // one card in numbers: holes, result, tables
  function read(c) {
    var n = (c.holes || []).length, st = n > 9 ? 0 : c.start || 0;
    var hs = (c.holes || []).map(function (h, i) { var s = h && typeof h.score === 'number' ? h.score : null, p = c.pars && typeof c.pars[i] === 'number' ? c.pars[i] : null; return { no: i + 1 + st, s: s, p: p, d: s == null || p == null ? null : s - p }; });
    var got = hs.filter(function (h) { return h.s != null; }), total = got.reduce(function (a, h) { return a + h.s; }, 0), par = got.every(function (h) { return h.p != null; }) ? got.reduce(function (a, h) { return a + h.p; }, 0) : null;
    var day = ''; try { day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(c.day + 'T12:00:00Z')); } catch (e) {}
    return { n: n, st: st, hs: hs, total: total, par: par, day: day, tables: n > 9 ? [table(hs.slice(0, 9), 'Out'), table(hs.slice(9), 'In')] : [table(hs, st ? 'In' : 'Out')] };
  }
  function result(r) { var b = el('div', 'big' + (r.total > 99 ? ' wide' : ''), r.total); if (r.par != null) b.append(el('span', '', sign(r.total - r.par))); return b; }
  // below the scores: the way out and why we have the card
  function foot(c, by, text, why) { var not = el('button', 'plain', text); not.type = 'button'; not.onclick = function () { refuse(by, c); }; return [not, el('p', 'small', why)]; }
  // several cards: one line each, a tap opens the scores
  function showAll(a) {
    var by = a.by || 'Your playing partner', N = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'], n = a.cards.length;
    var list = a.cards.map(function (c) { var r = read(c), k = c.course || {}, d = el('details', 'one'), s = el('summary'), at = el('span', 'at', k.club || k.course || ''), b = el('b', '', r.total); if (r.par != null) b.append(el('span', '', sign(r.total - r.par))); at.append(el('span', 'sub', [k.layout, r.day].filter(Boolean).join(' · '))); s.append(at, b); d.append.apply(d, [s].concat(r.tables)); return d; });
    pic([el('h1', '', by + ' kept ' + (N[n - 2] || n) + ' of your cards.')], [el('p', 'lead', 'Tap a round to see the scores. Once you claim it, it’s your round and you can change every score.')].concat(list,
      foot(a, by, 'These aren’t my cards', 'keddie keeps these cards because ' + (a.by || 'somebody') + ' played with you. Cards you don’t claim are deleted after 12 months.')), 'Claim ' + n + ' scorecards');
  }
  function show(c) {
    var by = c.by || 'Your playing partner', r = read(c), k = c.course || {};
    pic([el('p', 'club', k.club || k.course || ''), el('p', 'sub', [k.layout, r.day].filter(Boolean).join(' · ')), result(r)],
      [el('p', 'kept', by + ' kept your card' + (c.player ? ', ' + c.player : '')), el('h1', '', moment(r.hs)), el('h2', 'sec', 'Scorecard')].concat(r.tables,
        foot(c, by, 'This isn’t my card', 'keddie keeps this card because ' + (c.by || 'somebody') + ' played with you. If you don’t claim it, it’s deleted after ' + (c.person ? '12 months' : '90 days') + '.')), 'Claim scorecard');
  }
  // asks first: it can't be brought back from here
  function refuse(by, c) {
    var all = !!c.cards, no = button(all ? 'Delete these cards' : 'Delete this card', async function () { no.disabled = true; try { await ask(all || c.person ? 'refuse_link' : 'reject_card'); put(el('h1', '', 'Gone.'), el('p', 'lead', (all ? 'The cards are deleted. If yours are' : 'The card is deleted. If yours is') + ' still out there, ask for a new link.')); } catch (e) { no.disabled = false; no.textContent = 'Try again'; } }); no.className = 'cta dark';
    var back = el('button', 'plain', 'Go back'); back.type = 'button'; back.onclick = function () { (all ? showAll : show)(c); };
    put(el('h1', '', all ? 'Not your cards?' : 'Not your card?'), el('p', 'lead', 'We’ll delete ' + (all ? 'them' : 'it') + ' here. ' + by + ' can send the right one.'), no, back);
  }
  async function load() { if (!token) { gone(); return; } try { var c = await ask('card_by_link'), a = c ? null : await ask('cards_by_link'); if (c) show(c);
    else if (a && a.cards.length === 1) show(Object.assign({ player: a.player, by: a.by, person: true }, a.cards[0])); else if (a) showAll(a); else gone(); } catch (e) { offline(); } }
  load();
})();
