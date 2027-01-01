/* myCaddie phone app runtime.
   Renders the design canvas screens (.dc.html, bundled into screens.js by build.py) as one app:
   - a small template engine that follows the Design canvas format ({{holes}}, sc-if, sc-for, events, DCLogic classes)
   - a screen stack with native-feeling transitions (push slides in from the right, back slides out, tabs switch instantly)
   - swipe-back reveals the REAL previous screen underneath
   Nothing here is screen specific: change a screen on the canvas, rebuild, and the app follows. */
// ==== PHOTO STORE (David's test 14e, 2026-12-27, W382) ================================================================
// Photos of rounds sat in localStorage with everything else. That holds about 5 MB for ALL rounds together, roughly 15 to 25 photos; after that a
// new photo was dropped with a short message. They now live in IndexedDB, which has far more room. Nothing changes for the screens: this block
// answers localStorage's own calls for the photo keys (mycaddie.pics.* and mycaddie.roundPhoto*) from a copy in memory that is read once at start.
//   - Photos still in localStorage move over at start. The old copy goes only after the new one is safely stored.
//   - If the database is slow to open, the app starts without waiting longer than 400 ms and draws the screen again once the photos are there. A photo
//     added in that gap is put together with the stored ones, never over them.
//   - If the database can't be used at all, localStorage does the job as before (and says so when it is full).
//   - If a write fails, localStorage is tried; if that fails too, window gets "keddie-pics-failed" { key, reason } so the screen can tell the player.
// iOS can close the database while the app is in the background, so every write opens it again if needed.
(function () {
  var P = Storage.prototype, L = window.localStorage, DB = 'keddie-photos', ST = 'pics';
  var get0 = P.getItem, set0 = P.setItem, del0 = P.removeItem, key0 = P.key, clear0 = P.clear, len0 = Object.getOwnPropertyDescriptor(P, 'length').get;
  var mem = new Map(), ready = false, off = false, gone = new Set(), db = null, moved = 0, failed = 0, why = '', busy = 0;
  function isPic(k) { return k.indexOf('mycaddie.pics.') === 0 || k.indexOf('mycaddie.roundPhoto') === 0; }
  function nativeKeys() { var a = []; for (var i = 0, n = len0.call(L); i < n; i++) a.push(key0.call(L, i)); return a; }
  function names() { var a = nativeKeys(); if (off) return a; a = a.filter(function (k) { return !isPic(k) || (!ready && !mem.has(k) && !gone.has(k)); }); mem.forEach(function (v, k) { a.push(k); }); return a; }
  function reason(e) { return String((e && (e.name || e.message)) || e || 'error'); }
  function open() {
    if (db) return Promise.resolve(db);
    return new Promise(function (ok, no) {
      var q; try { q = window.indexedDB.open(DB, 1); } catch (e) { no(e); return; }
      if (!q) { no(new Error('no IndexedDB')); return; }
      q.onupgradeneeded = function () { q.result.createObjectStore(ST); };
      q.onsuccess = function () { db = q.result; db.onclose = function () { db = null; }; db.onversionchange = function () { try { db.close(); } catch (e) {} db = null; }; ok(db); };
      q.onerror = function () { no(q.error); }; q.onblocked = function () { no(new Error('blocked')); };
    });
  }
  // one transaction; resolves only when it is really stored. A connection iOS has closed is opened again once
  function run(mode, work, again) {
    return open().then(function (d) { return new Promise(function (ok, no) {
      var t, out; try { t = d.transaction(ST, mode, { durability: 'strict' }); out = work(t.objectStore(ST)); } catch (e) { no(e); return; }
      t.oncomplete = function () { ok(out && out.result); }; t.onabort = t.onerror = function () { no(t.error || new Error('aborted')); };
    }); }).catch(function (e) { if (again || reason(e) === 'QuotaExceededError') throw e; try { if (db) db.close(); } catch (x) {} db = null; return run(mode, work, true); });
  }
  // writes run one after the other, always with the newest value of the key
  var line = Promise.resolve(), waiting = new Set();
  function store(k) {
    if (waiting.has(k)) return; waiting.add(k); busy++;
    line = line.then(function () { waiting.delete(k); var v = mem.get(k); return run('readwrite', function (o) { return v === undefined ? o.delete(k) : o.put(v, k); }).then(function () { del0.call(L, k); }, function (e) {
      if (v === undefined) { failed++; why = reason(e); return; }
      try { set0.call(L, k, v); } catch (x) { failed++; why = reason(e); try { window.dispatchEvent(new CustomEvent('keddie-pics-failed', { detail: { key: k, reason: why } })); } catch (y) {} }
    }); }).then(function () { busy--; });
  }
  // the same round in two places: every photo once, the newer list decides about the cover
  function join(a, b) {
    if (!b || a === b) return a; if (!a) return b;
    try { var x = JSON.parse(a), y = JSON.parse(b); if (!Array.isArray(x.list) || !Array.isArray(y.list)) return b; var ids = new Set(y.list.map(function (p) { return p.id; }));
      var list = x.list.filter(function (p) { return !ids.has(p.id); }).concat(y.list).sort(function (p, q) { return (p.at || 0) - (q.at || 0); }); return JSON.stringify(Object.assign({}, x, y, { list: list, cover: y.cover || x.cover || null })); } catch (e) { return b; }
  }
  P.getItem = function (k) { k = String(k); if (this !== L || off || !isPic(k)) return get0.call(this, k); if (mem.has(k)) return mem.get(k); return ready || gone.has(k) ? null : get0.call(L, k); };
  P.setItem = function (k, v) { k = String(k); if (this !== L || off || !isPic(k)) return set0.call(this, k, v); mem.set(k, String(v)); gone.delete(k); if (ready) store(k); };
  P.removeItem = function (k) { k = String(k); if (this !== L || off || !isPic(k)) return del0.call(this, k); mem.delete(k); del0.call(L, k); if (ready) store(k); else gone.add(k); };
  P.clear = function () { if (this !== L || off) return clear0.call(this); var a = Array.from(mem.keys()); if (!ready) nativeKeys().filter(isPic).forEach(function (k) { gone.add(k); }); clear0.call(L); a.forEach(function (k) { L.removeItem(k); }); };
  P.key = function (i) { if (this !== L || off) return key0.call(this, i); var a = names(); return i >= 0 && i < a.length ? a[i] : null; };
  Object.defineProperty(P, 'length', { configurable: true, enumerable: true, get: function () { return this !== L || off ? len0.call(this) : names().length; } });
  function load() {
    return run('readonly', function (o) { var out = { result: [] }, q = o.openCursor(); q.onsuccess = function () { var c = q.result; if (c) { out.result.push([c.key, c.value]); c.continue(); } }; return out; });
  }
  // a database that never answers (seen on iOS after a crash) must not leave new photos in memory only: after 6 s localStorage takes over for this start
  var opening = Promise.race([load(), new Promise(function (ok, no) { setTimeout(function () { no(new Error('no answer')); }, 6000); })]).then(function (rows) {
    var early = new Map(mem), had = new Set(rows.map(function (r) { return r[0]; })), stored = new Map(rows), dirty = new Set();
    mem = new Map();
    stored.forEach(function (v, k) { if (gone.has(k)) dirty.add(k); else mem.set(k, v); });
    nativeKeys().filter(isPic).forEach(function (k) { if (gone.has(k)) return; mem.set(k, join(mem.get(k), get0.call(L, k))); dirty.add(k); moved++; });
    early.forEach(function (v, k) { mem.set(k, join(mem.get(k), v)); dirty.add(k); });
    ready = true; dirty.forEach(store); return had.size;
  }).catch(function (e) {
    // no database on this phone: back to localStorage, with what was added in the meantime
    off = true; why = reason(e); mem.forEach(function (v, k) { try { set0.call(L, k, join(get0.call(L, k), v)); } catch (x) { failed++; } });
  });
  window.keddiePics = {
    ready: function () { return ready || off; },
    // calls start at once when the photos are in, else after 400 ms, and tells whether it had to go ahead without them
    start: function (go) { var done = false, late = function (l) { if (done) return; done = true; go(l); }; opening.then(function () { late(false); }); setTimeout(function () { late(!ready && !off); }, 400); },
    whenReady: opening, idle: function () { return line.then(function () { return busy === 0; }); },
    status: function () { var n = 0, c = 0; mem.forEach(function (v) { n += v.length; c++; }); return 'pics=' + (off ? 'old' : ready ? 'ok' : 'wait') + '(' + c + ' ' + (n / 1048576).toFixed(1) + 'MB)' + (moved ? ' moved=' + moved : '') + (failed ? ' failed=' + failed : '') + (why ? '(' + why + ')' : '')
      + ' ls=' + (nativeKeys().reduce(function (s, k) { return s + k.length + (get0.call(L, k) || '').length; }, 0) / 1048576).toFixed(1) + 'MB'; }
  };
})();

(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM, h = React.createElement;

  // ---------------------------------------------------------------- template engine
  var CE = 'sc-camel-';
  var RAW = { select: 'sc-raw-select', table: 'sc-raw-table', tbody: 'sc-raw-tbody', thead: 'sc-raw-thead', tfoot: 'sc-raw-tfoot', tr: 'sc-raw-tr', td: 'sc-raw-td', th: 'sc-raw-th', caption: 'sc-raw-caption' };
  var UNRAW = {}; Object.keys(RAW).forEach(function (k) { UNRAW[RAW[k]] = k; });
  var BOOL = new Set('allowFullScreen async autoFocus autoPlay checked controls default defer disabled disablePictureInPicture disableRemotePlayback formNoValidate hidden itemScope loop multiple muted noModule noValidate open playsInline readOnly required reversed scoped seamless selected'.split(' '));
  var EV = { onclick: 'onClick', onchange: 'onChange', oninput: 'onInput', onsubmit: 'onSubmit', onkeydown: 'onKeyDown', onkeyup: 'onKeyUp', onkeypress: 'onKeyPress', onmousedown: 'onMouseDown', onmouseup: 'onMouseUp', onmouseenter: 'onMouseEnter', onmouseleave: 'onMouseLeave', onfocus: 'onFocus', onblur: 'onBlur', ondoubleclick: 'onDoubleClick', oncontextmenu: 'onContextMenu', onmousemove: 'onMouseMove', onmouseover: 'onMouseOver', onmouseout: 'onMouseOut', onpointerdown: 'onPointerDown', onpointerup: 'onPointerUp', onpointermove: 'onPointerMove', onpointerenter: 'onPointerEnter', onpointerleave: 'onPointerLeave', onpointercancel: 'onPointerCancel', onpointerover: 'onPointerOver', onpointerout: 'onPointerOut', ongotpointercapture: 'onGotPointerCapture', onlostpointercapture: 'onLostPointerCapture', ontouchstart: 'onTouchStart', ontouchend: 'onTouchEnd', ontouchmove: 'onTouchMove', ontouchcancel: 'onTouchCancel', ondragstart: 'onDragStart', ondragend: 'onDragEnd', ondragenter: 'onDragEnter', ondragleave: 'onDragLeave', ondragover: 'onDragOver', onanimationstart: 'onAnimationStart', onanimationend: 'onAnimationEnd', onanimationiteration: 'onAnimationIteration', ontransitionend: 'onTransitionEnd', onscroll: 'onScroll', onwheel: 'onWheel' };
  var UT = '(?:=\\s*"[^"]*"|=\\s*\'[^\']*\'|=(?!\\s*["\'])|[^>=])*';
  var UN = new RegExp('(<!---?>|<!--[\\s\\S]*?--!?>)|(<(script|style|textarea|title)(?=[\\s/>])' + UT + '>)([\\s\\S]*?<\\/\\3(?=[\\s/>])[^>]*>)|<[a-zA-Z][^\\s/>]*(?=[\\s/>])' + UT + '>', 'gi');
  var ZN = /=\s*"[^"]*"|=\s*'[^']*'|(\s)([a-z]+[A-Z][A-Za-z0-9]*)(?=\s*=)/g;
  function camelize(s) { return s.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); }); }
  function keepCase(html) {
    var fix = function (t) { return t.replace(ZN, function (r, o, s) { return s === undefined ? r : o + CE + s.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); }); }); };
    return html.replace(UN, function (t, r, o, s, i) { return r !== undefined ? t : o ? fix(o) + i : fix(t); });
  }
  function prep(html) {
    html = keepCase(html);
    Object.keys(RAW).forEach(function (k) { html = html.replace(new RegExp('(</?)' + k + '(?=[\\s>])', 'gi'), '$1' + RAW[k]); });
    return html;
  }
  function lookup(scope, path) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false; if (path === 'null') return null; if (path === 'undefined') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function getter(text) {
    if (text.indexOf('{{') < 0) return function () { return text; };
    var whole = text.match(/^\s*\{\{([\s\S]+?)\}\}\s*$/);
    if (whole) { var p = whole[1]; return function (s) { return lookup(s, p); }; }
    var parts = text.split(/\{\{([\s\S]+?)\}\}/g);
    return function (s) { return parts.map(function (x, i) { if (!(i & 1)) return x; var v = lookup(s, x); return v == null ? '' : v; }).join(''); };
  }
  function parseStyle(str) {
    var o = {};
    String(str).split(';').forEach(function (d) {
      var i = d.indexOf(':'); if (i < 0) return;
      var k = d.slice(0, i).trim(), v = d.slice(i + 1).trim(); if (!k) return;
      o[k.indexOf('--') === 0 ? k : camelize(k)] = v;
    });
    return o;
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function attrGetters(el) {
    var out = [], svg = el.namespaceURI === SVGNS;
    Array.prototype.forEach.call(el.attributes, function (a) {
      var n = a.name, v = a.value;
      if (n.indexOf(CE) === 0) n = camelize(n.slice(CE.length));
      if (n === 'hint-size' || n.indexOf('hint-placeholder') === 0) return;
      if (n === 'class') n = 'className';
      else if (n === 'for') n = 'htmlFor';
      else if (n === 'xlink:href') n = 'xlinkHref';
      else if (svg && n.indexOf('-') > 0 && n.indexOf('data-') !== 0 && n.indexOf('aria-') !== 0) n = camelize(n);
      else if (/^on/i.test(n)) n = EV[n.toLowerCase()] || ('on' + n[2].toUpperCase() + n.slice(3));
      if (n === 'checked' && el.localName === 'input' && v.indexOf('{{') < 0) { out.push(['defaultChecked', function () { return true; }]); return; }
      if (v === '' && BOOL.has(n)) { out.push([n, function () { return true; }]); return; }
      out.push([n, getter(v)]);
    });
    return out;
  }
  function compileText(node) {
    var t = node.nodeValue || '';
    if (t.indexOf('{{') < 0) { if (!t.trim() && t.indexOf(' ') < 0) return null; return function () { return t; }; }
    var parts = t.split(/\{\{([\s\S]+?)\}\}/g);
    var par = node.parentNode, inSvgText = par && par.namespaceURI === SVGNS && /^(text|tspan|textPath|a)$/.test(par.localName);
    return function (s, k) {
      return h(React.Fragment, { key: k }, parts.map(function (x, i) {
        if (!(i & 1)) return x;
        var v = lookup(s, x);
        if (v == null || typeof v === 'boolean') return null;
        if (React.isValidElement(v) || Array.isArray(v)) return h(React.Fragment, { key: i }, v);
        return h(inSvgText ? 'tspan' : 'span', { key: i, className: 'sc-interp' }, String(v));
      }));
    };
  }
  function compileChildren(node) { var a = []; node.childNodes.forEach(function (c) { var f = compileNode(c); if (f) a.push(f); }); return a; }
  function renderAll(fns, s) { return fns.map(function (f, i) { return f(s, i); }); }
  function compileNode(node) {
    if (node.nodeType === 3) return compileText(node);
    if (node.nodeType !== 1) return null;
    var tag = node.localName;
    if (tag === 'sc-if') {
      var cond = getter(node.getAttribute('value') || ''), kids = compileChildren(node);
      return function (s, k) { return cond(s) ? h(React.Fragment, { key: k }, renderAll(kids, s)) : null; };
    }
    if (tag === 'sc-for') {
      var list = getter(node.getAttribute('list') || ''), as = node.getAttribute('as') || 'item', body = compileChildren(node);
      return function (s, k) {
        var arr = list(s); if (!Array.isArray(arr)) arr = [];
        return h(React.Fragment, { key: k }, arr.map(function (it, i) {
          var sc = Object.assign({}, s); sc[as] = it; sc.$index = i;
          return h(React.Fragment, { key: i }, renderAll(body, sc));
        }));
      };
    }
    if (tag === 'sc-helmet' || tag === 'helmet' || tag === 'script') return null;
    var real = UNRAW[tag] || node.localName;
    var getters = attrGetters(node);
    var taText = real === 'textarea' && node.textContent.indexOf('{{') >= 0 ? getter(node.textContent) : null;
    var kids = taText ? [] : compileChildren(node);
    return function (s, k) {
      var p = { key: k };
      for (var i = 0; i < getters.length; i++) {
        var n = getters[i][0], v = getters[i][1](s);
        if (n === 'style' && typeof v === 'string') v = parseStyle(v);
        if (n.indexOf('on') === 0 && n.length > 2 && n[2] === n[2].toUpperCase() && typeof v !== 'function') continue;
        if ((n === 'value' || n === 'checked') && v === undefined) v = n === 'checked' ? false : '';
        p[n] = v;
      }
      if (taText && !('value' in p)) { p.defaultValue = String(taText(s)); }
      return h.apply(null, [real, p].concat(renderAll(kids, s)));
    };
  }
  function compileTemplate(html) {
    var t = document.createElement('template');
    t.innerHTML = prep(html);
    var fns = compileChildren(t.content);
    return function (s) { return renderAll(fns, s); };
  }

  // ---------------------------------------------------------------- logic classes
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (p, cb) { if (this.__host) this.__host.__setLogicState(p, cb); };
  DCLogic.prototype.forceUpdate = function (cb) { if (this.__host) this.__host.forceUpdate(cb); };
  DCLogic.prototype.componentDidMount = function () {};
  DCLogic.prototype.componentDidUpdate = function () {};
  DCLogic.prototype.componentWillUnmount = function () {};
  DCLogic.prototype.renderVals = function () { return {}; };

  // Every screen's code sees its own `document` and `window`: lookups stay inside that screen (several screens can be
  // mounted at once in the stack), and global listeners only fire while the screen is on top.
  function scopedGlobals(name) {
    var wraps = new WeakMap();
    function wrap(fn) {
      if (typeof fn !== 'function') return fn;
      var w = wraps.get(fn);
      if (!w) { w = function (ev) {
        if (App.activeName() !== name) return;
        // Phones capture a finger on the element it touched; moving that capture to <body> (swipe rows do) fires a
        // lostpointercapture on the row that the screens would take as "finger lifted". Only body's own loss counts.
        if (ev && ev.type === 'lostpointercapture' && ev.target !== document.body && ev.target !== document.documentElement) return;
        return fn.apply(this, arguments);
      }; wraps.set(fn, w); }
      return w;
    }
    function layer() { var l = App.layerOf(name); return l || document; }
    var docOver = {
      querySelector: function (s) { return layer().querySelector(s); },
      querySelectorAll: function (s) { return layer().querySelectorAll(s); },
      getElementById: function (id) { return layer().querySelector('#' + CSS.escape(id)); },
      addEventListener: function (t, fn, o) { document.addEventListener(t, wrap(fn), o); },
      removeEventListener: function (t, fn, o) { document.removeEventListener(t, wraps.get(fn) || fn, o); }
    };
    function proxy(target, over) {
      return new Proxy(target, {
        get: function (t, k) {
          if (Object.prototype.hasOwnProperty.call(over, k)) return over[k];
          var v = t[k];
          if (typeof v === 'function' && typeof k === 'string' && /^[a-z]/.test(k)) return v.bind(t);
          return v;
        },
        set: function (t, k, v) { t[k] = v; return true; }
      });
    }
    var doc = proxy(document, docOver);
    var winOver = {
      document: doc,
      addEventListener: function (t, fn, o) { window.addEventListener(t, wrap(fn), o); },
      removeEventListener: function (t, fn, o) { window.removeEventListener(t, wraps.get(fn) || fn, o); }
    };
    var win = proxy(window, winOver);
    winOver.window = win; winOver.self = win; winOver.globalThis = win;
    return { window: win, document: doc };
  }

  // Phone held sideways: keep the app upright to the phone (like a portrait-locked app). Screens that have their own
  // landscape view (Home's full-screen viewer) rotate themselves inside it, as on the canvas.
  function devAngle() {
    var a = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : ((window.orientation || 0) + 360) % 360;
    return a;
  }
  function sideways() { return window.matchMedia('(pointer: coarse)').matches && window.innerWidth > window.innerHeight; }
  // A screen showing its own full-screen landscape view (Home's media viewer: an open dialog on the top screen) gets the
  // real landscape screen, untransformed: iOS doesn't deliver taps reliably inside a rotated page.
  function landView() {
    var t = stack[stack.length - 1];
    return !!(t && LANDVIEW[t.name] && t.el.querySelector(LANDVIEW[t.name]));
  }
  var LANDVIEW = { Main: '[role="dialog"][aria-modal="true"]', RoundRecord: '[data-landview]' };  // My Round's Full Scorecard: the one landscape exception (David, 2026-12-14)
  var orientMode = '';
  function orient() {
    var s = document.getElementById('stage'); if (!s) return;
    var mode = !sideways() ? 'portrait' : landView() ? 'land' : 'rot';
    if (mode !== orientMode) {
      orientMode = mode;
      s.classList.toggle('rot', mode === 'rot'); s.classList.toggle('land', mode === 'land');
      s.style.width = s.style.height = s.style.transform = '';
      // Sideways outside the media viewer: home-screen web apps can't lock to portrait and a counter-rotated page gets
      // its finger directions wrong, so we ask to turn the phone upright instead (David chose this, 2026-12-12)
      document.body.classList.toggle('turnup', mode === 'rot');
      Object.keys(window.__dcHosts || {}).forEach(function (k) { try { window.__dcHosts[k].forceUpdate(); } catch (e) {} });
    }
    s.style.setProperty('--dcz', String(stageW() / 390));
  }
  var orientQueued = false;
  function orientSoon() { if (orientQueued) return; orientQueued = true; requestAnimationFrame(function () { orientQueued = false; orient(); }); }
  // iOS home-screen apps can keep stale touch regions after the phone turns (taps land nowhere or at the wrong spot).
  // Once a rotation has settled, take the stage out of the page and put it back so iOS rebuilds them; scroll positions are kept.
  var lastDims = '', settleT = 0, rebuilds = 0;
  function rotFixOn() { try { return localStorage.getItem('mycaddie.rotfix') !== 'off'; } catch (e) { return true; } }
  function settle() {
    clearTimeout(settleT);
    settleT = setTimeout(function () {
      var d = innerWidth + 'x' + innerHeight; if (d === lastDims) return;
      var first = !lastDims; lastDims = d; if (first || !rotFixOn()) return;
      var s = document.getElementById('stage'); if (!s) return;
      var keep = [];
      s.querySelectorAll('*').forEach(function (el) { if (el.scrollTop || el.scrollLeft) keep.push([el, el.scrollTop, el.scrollLeft]); });
      s.style.display = 'none'; void s.offsetHeight; s.style.display = '';
      keep.forEach(function (k) { k[0].scrollTop = k[1]; k[0].scrollLeft = k[2]; });
      // nudge iOS to finish its rotation: re-apply the viewport tag and the page scroll
      var vp = document.querySelector('meta[name=viewport]');
      if (vp) { var c = vp.getAttribute('content'); vp.setAttribute('content', c + ', shrink-to-fit=no'); setTimeout(function () { vp.setAttribute('content', c); }, 30); }
      window.scrollTo(0, 1); setTimeout(function () { window.scrollTo(0, 0); }, 30);
      rebuilds++; dbgPaint();
    }, 600);
  }
  function viewerTurn() {
    if (orientMode === 'land') return 'none';
    return orientMode === 'rot' && devAngle() === 270 ? 'translateY(' + stageH() + 'px) rotate(-90deg)' : 'translateX(' + stageW() + 'px) rotate(90deg)';
  }
  // Board size in the screens' terms: the phone's portrait width and height, however it's held
  function stageW() { var s = document.getElementById('stage'); return s ? Math.min(s.clientWidth, s.clientHeight) || 390 : 390; }
  function stageH() { var s = document.getElementById('stage'); return s ? Math.max(s.clientWidth, s.clientHeight) || 844 : 844; }
  var defs = {};
  // PRIVATE MAP DATA (2026-12-20): build.py cut licensed map blocks out of the public build and left tokens
  // (<!--KPM:name--> / /*KPM:name*/). Put back the real block from the payload the scan server sent (localStorage
  // 'keddie.map', see the MAP LOADER at the end), else the canvas' fallback ("map not loaded" state).
  function privFill(text) {
    var P = window.DC_PRIVATE || {}, fb = P.fallbacks || {}, got = window.keddieMapBlocks ? window.keddieMapBlocks() : null;
    return String(text).replace(/<!--KPM:([\w-]+)-->|\/\*KPM:([\w-]+)\*\//g, function (m, a, b) {
      var k = a || b; return got && typeof got[k] === 'string' ? got[k] : (fb[k] || '');
    });
  }
  window.__dcPrivReset = function () { Object.keys(defs).forEach(function (n) { var s = window.DC_SCREENS[n]; if (s && /KPM:/.test(s.template + s.js)) delete defs[n]; }); };
  function getDef(name) {
    if (defs[name]) return defs[name];
    var src = window.DC_SCREENS[name]; if (!src) throw new Error('Unknown screen ' + name);
    if (/KPM:/.test(src.template + src.js)) src = { template: privFill(src.template), js: privFill(src.js), props: src.props, css: src.css, title: src.title };
    var g = scopedGlobals(name), Cls = null, err = null;
    try {
      Cls = new Function('DCLogic', 'StreamableLogic', 'React', 'window', 'document', 'self', 'globalThis', 'DCW', 'DCH', 'DCTURN',
        src.js + '\n;return typeof Component !== "undefined" ? Component : undefined;')(DCLogic, DCLogic, React, g.window, g.document, g.window, g.window, stageW, stageH, viewerTurn);
    } catch (e) { err = e; console.error('[' + name + '] logic failed to load', e); }
    var props = {};
    Object.keys(src.props || {}).forEach(function (k) { if (k[0] !== '$' && src.props[k] && 'default' in src.props[k]) props[k] = src.props[k].default; });
    defs[name] = { name: name, Cls: Cls || DCLogic, err: err, tpl: compileTemplate(src.template), props: props };
    return defs[name];
  }

  class Host extends React.Component {
    constructor(p) {
      super(p);
      var d = p.def, logic;
      try { logic = new d.Cls(Object.assign({}, d.props)); } catch (e) { console.error(e); logic = new DCLogic({}); this.ctorErr = e; }
      logic.__host = this; this.logic = logic; (window.__dcHosts = window.__dcHosts || {})[p.def.name] = this;
      this.state = logic.state || {};
    }
    __setLogicState(p, cb) { this.setState(p, cb); }
    componentDidMount() { this.logic.state = this.state; try { this.logic.componentDidMount(); } catch (e) { console.error(e); } }
    componentDidUpdate(pp, ps) { this.logic.state = this.state; try { this.logic.componentDidUpdate(this.logic.props, ps); } catch (e) { console.error(e); } }
    componentWillUnmount() { try { this.logic.componentWillUnmount(); } catch (e) { console.error(e); } }
    render() {
      this.logic.state = this.state;
      var vals, err = this.props.def.err || this.ctorErr;
      try { vals = Object.assign({}, this.logic.props, this.logic.renderVals() || {}); }
      catch (e) { console.error(e); err = e; vals = Object.assign({}, this.logic.props); }
      return h('div', { className: 'dc-host' },
        err ? h('div', { className: 'dc-error' }, this.props.def.name + ': ' + (err.message || err)) : null,
        this.props.def.tpl(vals));
    }
  }

  // ---------------------------------------------------------------- scoped screen CSS
  function scopeSel(sel, scope) {
    return splitTop(sel).map(function (s) {
      s = s.trim(); if (!s) return s;
      var m = s.match(/^(html|body|:root)\b(.*)$/);
      if (m) return scope + m[2].replace(/^\s*body\b/, '');
      return scope + ' ' + s;
    }).join(', ');
  }
  function splitTop(sel) { var out = [], d = 0, cur = ''; for (var i = 0; i < sel.length; i++) { var c = sel[i]; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
  function scopeRules(rules, scope) {
    var out = '';
    Array.prototype.forEach.call(rules, function (r) {
      if (r.type === 1) out += scopeSel(r.selectorText, scope) + '{' + r.style.cssText + '}\n';
      else if (r.type === 4) out += '@media ' + r.conditionText + '{' + scopeRules(r.cssRules, scope) + '}\n';
      else if (r.type === 12) out += '@supports ' + r.conditionText + '{' + scopeRules(r.cssRules, scope) + '}\n';
      else out += r.cssText + '\n';
    });
    return out;
  }
  var cssDone = {};
  function ensureCss(name) {
    if (cssDone[name]) return; cssDone[name] = true;
    var css = window.DC_SCREENS[name].css || ''; if (!css) return;
    var el = document.createElement('style'); el.setAttribute('data-for', name);
    el.textContent = css; document.head.appendChild(el);
    try { el.textContent = scopeRules(el.sheet.cssRules, '[data-screen="' + name + '"]'); } catch (e) { console.error('css scope', name, e); }
  }

  // ---------------------------------------------------------------- app shell: screen stack
  var CFG = window.DC_APP || {};
  var TABS = CFG.tabs || [];
  var SHEETS = CFG.sheets || [];
  // SLIDERS: full-screen boards that slide themselves in/out (their [data-sheet] moves); routed like sheets, but the real screen underneath shifts and dims like a push (Course, 2026-12-13)
  var SLIDERS = CFG.sliders || [];
  var OVER = CFG.over || [];   // full screens that push OVER a slider (Course Info) instead of replacing it: Start a Round (design 22, 2026-12-21), so back returns to Course Info
  var stage, stack = [], busy = false;
  var DUR = 300, EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';                 // push (HEADER RULE, David 2026-12-13)
  var BDUR = 280, BEASE = 'cubic-bezier(0.25, 0.8, 0.35, 1)';             // back / release

  var App = window.DCApp = {
    activeName: function () { var t = stack[stack.length - 1]; return t && !t.leaving ? t.name : null; },
    layerOf: function (name) { for (var i = stack.length - 1; i >= 0; i--) if (stack[i].name === name) return stack[i].el; return null; },
    stack: function () { return stack.map(function (e) { return e.name; }); },
    // For the lock screen card: a screen's logic without showing it, and the open screen rebuilt from saved data
    logic: function (name) { var d = getDef(name); return new d.Cls(Object.assign({}, d.props)); },
    refresh: function () { var t = stack[stack.length - 1]; if (busy) { setTimeout(App.refresh, 80); return; } if (t && !t.leaving) refresh(t); }
  };
  function isTab(n) { return TABS.indexOf(n) >= 0; }
  function isSheet(n) { return SHEETS.indexOf(n) >= 0; }
  function isSlider(n) { return SLIDERS.indexOf(n) >= 0; }
  function flatTop() { var t = stack[stack.length - 1]; return t && isSheet(t.name) && !isSlider(t.name); }

  function makeEntry(name) {
    ensureCss(name);
    var el = document.createElement('div');
    el.className = 'dc-layer'; el.setAttribute('data-screen', name);
    if (isSheet(name)) el.setAttribute('data-kind', 'sheet');
    if (isSlider(name)) el.setAttribute('data-slider', '');   // sliders bring their own dim (the runtime dims the real screen below), so no sheet backdrop
    var dim = document.createElement('div'); dim.className = 'dc-dim'; el.appendChild(dim);
    var mount = document.createElement('div'); mount.className = 'dc-mount'; el.appendChild(mount);
    stage.appendChild(el);
    var e = { name: name, el: el, dim: dim, root: ReactDOM.createRoot(mount), gen: 0 };
    renderEntry(e);
    return e;
  }
  function renderEntry(e) {
    var def = getDef(e.name);
    ReactDOM.flushSync(function () { e.root.render(h(Host, { key: e.name + ':' + e.gen, def: def })); });
  }
  function dropEntry(e) { observeTop(null); try { e.root.unmount(); } catch (x) {} e.el.remove(); }

  // Coming back to a screen: rebuild it from saved data (screens read localStorage when they start), keep scroll positions
  function refresh(e) {
    var saved = [];
    e.el.querySelectorAll('*').forEach(function (n, i) { if (n.scrollTop || n.scrollLeft) saved.push({ i: i, t: n.scrollTop, l: n.scrollLeft, k: n.getAttribute('data-ch-scroll') }); });
    var count = e.el.querySelectorAll('*').length;
    e.gen++; renderEntry(e);
    var all = e.el.querySelectorAll('*');
    saved.forEach(function (s) {
      var n = s.k ? e.el.querySelector('[data-ch-scroll="' + s.k + '"]') : (all.length === count ? all[s.i] : null);
      if (n) { n.scrollTop = s.t; n.scrollLeft = s.l; }
    });
  }

  // Which layer shows under the top one: the previous screen; under a sheet page, the first real screen below it
  function underIndex() {
    var top = stack.length - 1; if (top < 1) return -1;
    var i = top - 1;
    if (isSheet(stack[top].name)) while (i > 0 && isSheet(stack[i].name)) i--;
    return i;
  }
  function layout() {
    var top = stack.length - 1, u = underIndex();
    stack.forEach(function (e, i) {
      e.el.style.zIndex = String(i + 1);
      e.el.style.visibility = (i === top || i === u) ? 'visible' : 'hidden';
      e.el.style.pointerEvents = i === top ? '' : 'none';
      e.el.setAttribute('aria-hidden', i === top ? 'false' : 'true');
    });
    if (u >= 0) setUnder(stack[u], flatTop() ? 1 : 0);
    observeTop(stack[top]);
  }
  // p = how far the top screen has moved away (0 = covering, 1 = gone): previous screen drifts in from the left and brightens
  function setUnder(e, p, trans) {
    var w = stage.clientWidth, x = flatTop() ? 0 : -0.28 * w * (1 - p);
    e.el.style.transition = trans ? 'transform ' + trans : 'none';
    e.el.style.transform = x ? 'translateX(' + x + 'px)' : '';
    e.dim.style.transition = trans ? 'opacity ' + trans : 'none';
    e.dim.style.opacity = String(flatTop() ? 0 : 0.16 * (1 - p));
  }
  // Edge swipe vs sideways scrollers (2026-12-14): on iOS a back swipe that starts over a horizontal scroller (My Round's photo strip)
  // let Safari scroll that strip instead and cancel the pointer, so the screen sprang back ("reopened"). A sideways move that starts
  // within 16px of the left edge on a pushed screen now blocks native scrolling, so the screen's own swipe-back keeps the pointer.
  var edgeT = null;
  function edgeStart(ev) {
    edgeT = null; if (stack.length < 2 || !ev.touches || ev.touches.length !== 1) return;
    var t = ev.touches[0], r = stage.getBoundingClientRect(); if (t.clientX - r.left > 16) return;
    if (ev.target && ev.target.closest && ev.target.closest('[aria-modal="true"]')) return;   // sheets and dialogs have no swipe back: let their own sideways strips scroll (Start a Round tee tiles)
    edgeT = { x: t.clientX, y: t.clientY, on: false };
  }
  function edgeMove(ev) {
    if (!edgeT || !ev.touches || ev.touches.length !== 1) return;
    var t = ev.touches[0], dx = t.clientX - edgeT.x, dy = t.clientY - edgeT.y;
    if (!edgeT.on) { if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return; if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) { edgeT = null; return; } edgeT.on = true; }
    if (ev.cancelable) ev.preventDefault();
  }
  // Follow the screens' own swipe-back (they move their [data-ch-root]) so the real previous screen moves along
  var mo = null, moRoot = null;
  function observeTop(e) {
    if (mo) { mo.disconnect(); mo = null; moRoot = null; }
    if (!e || stack.length < 2 || (isSheet(e.name) && !isSlider(e.name))) return;
    var root = isSlider(e.name) ? e.el.querySelector('[data-ch-root] > [data-sheet]') : e.el.querySelector('[data-ch-root]'); if (!root) return;
    moRoot = root;
    mo = new MutationObserver(function () {
      var u = underIndex(); if (u < 0 || busy) return;
      var x = shiftOf(root), w = stage.clientWidth || 1;
      var tr = root.style.transition && root.style.transition !== 'none' ? root.style.transition.replace(/^transform\s+/, '') : '';
      var p = Math.max(0, Math.min(1, x / w));
      setUnder(stack[u], p, tr);
      // header crossfade while the screen follows the finger; ends when the screen resets (transform cleared, no transition)
      clearTimeout(e._hfxT);
      if (x > 0) { hfxStart(e, stack[u]); hfxSet(p, tr); }
      else if (hfx && hfx.top === e && !e.el.classList.contains('dc-hdin-l')) {
        if (tr) { hfxSet(0, tr); var f = hfx; e._hfxT = setTimeout(function () { if (hfx === f) hfxEnd(); }, (parseFloat(tr) || 0.3) * 1000 + 60); }
        else hfxEnd();
      }
    });
    mo.observe(root, { attributes: true, attributeFilter: ['style'] });
  }
  function shiftOf(root) { var t = root.style.transform || ''; if (/translateX\(100%\)/.test(t)) return stage.clientWidth; var m = /translateX\((-?[\d.]+)px\)/.exec(t); return m ? parseFloat(m[1]) : 0; }

  // ---- HEADER RULE (David, 2026-12-13): on push / back / swipe back the header never slides. The top screen's header is held in place
  // (counter-moved) and its contents fade; the screen underneath gets a static copy of its header laid over the bar that fades the other way.
  function headOf(e) {
    if (!e) return null;
    var lr = e.el.getBoundingClientRect(), best = null, bd = 1e9;
    e.el.querySelectorAll('[data-app-head], [data-ch-header]').forEach(function (h) {
      var r = h.getBoundingClientRect(); if (!r.width || !r.height || r.top - lr.top > 40) return;
      var cs = getComputedStyle(h); if (cs.visibility === 'hidden' || cs.display === 'none') return;
      var sh = h.closest('[data-sheet]'), ref = sh && e.el.contains(sh) ? sh.getBoundingClientRect().left : lr.left;   // a slider's sheet may still sit off-screen
      var d = Math.abs(r.left - ref); if (d <= bd) { bd = d; best = h; }
    });
    return bd < lr.width * 0.5 ? best : null;
  }
  var hfx = null;   // { wrap, uh, th, top }
  function hfxStart(topE, underE) {
    if (hfx && hfx.top === topE) return hfx;
    hfxEnd();
    var uh = headOf(underE), th = headOf(topE);
    var f = { top: topE, uh: uh, th: th, wrap: null };
    // the bar stays solid while it is held (iOS: one shared bar); transparent bars get the white the screens use at rest
    if (th) { f.thBg = th.style.background; var bg = getComputedStyle(th).backgroundColor; if (!bg || bg === 'transparent' || /rgba\(.*,\s*0\)$/.test(bg)) th.style.background = 'var(--k-card, #FFFFFF)'; }
    if (uh) {
      var w = document.createElement('div'); w.className = 'dc-headfx'; w.setAttribute('data-screen', underE.name); w.setAttribute('aria-hidden', 'true');
      var c = uh.cloneNode(true);
      c.removeAttribute('data-ch-header'); c.querySelectorAll('[data-ch-veil]').forEach(function (v) { v.remove(); });
      c.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
      c.style.transform = 'none'; c.style.transition = 'none'; c.style.background = 'transparent'; c.style.boxShadow = 'none'; c.style.borderBottom = '0';
      c.style.position = 'absolute'; c.style.top = '0'; c.style.left = '0'; c.style.right = '0'; c.style.width = '100%'; c.style.height = uh.offsetHeight + 'px';
      w.style.height = uh.offsetHeight + 'px';
      w.appendChild(c); stage.appendChild(w); f.wrap = w;
      uh.style.visibility = 'hidden';
    }
    hfx = f; return f;
  }
  function hfxSet(p, trans) {   // p: 1 = under screen's header fully shown
    if (!hfx || !hfx.wrap) return;
    hfx.wrap.style.transition = trans ? 'opacity ' + trans : 'none'; hfx.wrap.style.opacity = String(p);
  }
  function hfxEnd() {
    if (!hfx) return;
    if (hfx.uh) hfx.uh.style.visibility = '';
    if (hfx.wrap) hfx.wrap.remove();
    if (hfx.th) { hfx.th.classList.remove('dc-hdin', 'dc-hdout'); if (hfx.thBg !== undefined) hfx.th.style.background = hfx.thBg; }
    if (hfx.ovs) hfx.ovs.forEach(function (o) { o[0].style.overflow = o[1]; o[0].style.contain = o[2]; });
    hfx = null;
  }
  // let the held header reach past the moving page's left edge while it moves
  function hfxOpen(els) { if (!hfx) return; hfx.ovs = hfx.ovs || []; els.forEach(function (el) { if (!el) return; hfx.ovs.push([el, el.style.overflow, el.style.contain]); el.style.overflow = 'visible'; el.style.contain = 'none'; }); }

  function animate(el, from, to, done, dur, ease) {
    dur = dur || DUR; ease = ease || EASE;
    el.style.transition = 'none'; el.style.transform = from; void el.offsetWidth;
    el.style.transition = 'transform ' + dur + 'ms ' + ease; el.style.transform = to;
    var fin = false, end = function (ev) { if (ev && ev.target !== el) { el.addEventListener('transitionend', end, { once: true }); return; } if (fin) return; fin = true; el.style.transition = ''; done && done(); };
    el.addEventListener('transitionend', end, { once: true }); setTimeout(end, dur + 80);
  }

  function push(name, instant) {
    var prev = stack[stack.length - 1];
    var e = makeEntry(name); stack.push(e); layout();
    if (!instant && prev && isSlider(name)) {
      setUnder(prev, 1); void prev.el.offsetWidth; setUnder(prev, 0, DUR + 'ms ' + EASE);
      var f = hfxStart(e, prev); hfxSet(1); void stage.offsetWidth; hfxSet(0, DUR + 'ms ' + EASE);
      // the board may draw its header a moment after mounting: hold it as soon as it appears, in step with the sheet's own slide
      // the board re-creates its first-level header right after mounting, so the hold is a class on the layer (CSS finds [data-app-head])
      e.el.style.setProperty('--dcd', '0ms'); e.el.classList.add('dc-hdin-l');
      hfxOpen([e.el, e.el.querySelector('[data-ch-root]'), e.el.querySelector('[data-ch-root] > [data-sheet]')]);
      setTimeout(function () { e.el.classList.remove('dc-hdin-l'); e.el.style.removeProperty('--dcd'); if (hfx === f) hfxEnd(); }, DUR + 60);
      return;
    }
    if (instant || !prev || isSheet(name)) { finishPush(); return; }
    busy = true;
    setUnder(prev, 1); setUnder(prev, 0, DUR + 'ms ' + EASE);
    var hf = hfxStart(e, prev); hfxSet(1); void stage.offsetWidth; hfxSet(0, DUR + 'ms ' + EASE);
    if (hf.th) { hfxOpen([e.el, e.el.querySelector('[data-ch-root]')]); hf.th.classList.add('dc-hdin'); }
    animate(e.el, 'translateX(100%)', 'translateX(0)', function () { e.el.style.transform = ''; hfxEnd(); busy = false; finishPush(); });
  }
  function finishPush() { layout(); setTimeout(dropEndedRound, 350); }

  // W380 (David, 2026-12-27): "Save round" ends the live round and pushes My Round over round mode. Round mode then stayed underneath: the swipe
  // back showed the finished summary and jumped to Play at the end, with Play being built in the middle of the gesture. So once My Round has
  // landed, the screens below it make room for Play, opened at Past Rounds (that is what My Round's back arrow says). From then on the swipe
  // is the same as when a round is opened from the list. A round that is still going (nextRound or liveHole kept) stays where it is.
  function dropEndedRound() {
    var top = stack[stack.length - 1], raw = function (k) { try { return localStorage.getItem('mycaddie.' + k); } catch (e) { return null; } };
    if (!top || top.name !== 'RoundRecord' || !stack.some(function (e) { return e.name === 'RoundHole'; })) return;
    if (raw('nextRound') || raw('liveHole') || raw('roundFrom') !== 'Play.dc.html') return;
    var root = top.el.querySelector('[data-ch-root]');
    if (busy || (root && shiftOf(root))) { setTimeout(dropEndedRound, 200); return; }   // a swipe is going on: after it
    try { sessionStorage.setItem('mycaddie.coursesTab', 'rounds'); } catch (e) {}
    var old = stack.slice(0, -1), under = makeEntry('Play');
    stack = [under, top]; old.forEach(dropEntry); layout();   // layout also watches the top screen again, dropEntry had stopped that
  }

  // W384 (David, 2026-12-27): leaving round mode changes what Play shows ("Continue round" or not). Play used to be drawn again only after the
  // slide, so the old button showed on the way and the screen jumped at the end. Leaving by a button now draws it first, then slides.
  function popTo(index, instant) {
    var top = stack[stack.length - 1], target = stack[index], fresh = false;
    var swiped = top.el.querySelector('[data-ch-root]'), already = swiped && shiftOf(swiped) > stage.clientWidth * 0.5;
    var done = function () {
      hfxEnd();
      var gone = stack.splice(index + 1);
      gone.forEach(dropEntry);
      target.el.style.transform = ''; target.el.style.transition = ''; target.dim.style.opacity = '0';
      if (!fresh) refresh(target); layout(); busy = false;
    };
    if (top.name === 'RoundHole' && target.name === 'Play' && !instant && !already) { refresh(target); fresh = true; }
    if (instant || already || isSheet(top.name) || underIndex() !== index) {
      if (underIndex() !== index && !instant && !already && !isSheet(top.name)) {
        // jumping back several screens: show the target under the leaving one
        target.el.style.visibility = 'visible'; target.el.style.zIndex = String(stack.length);
        top.el.style.zIndex = String(stack.length + 1);
        busy = true; top.leaving = true; hfxBack(top, target);
        animate(top.el, 'translateX(0)', 'translateX(100%)', done, BDUR, BEASE);
        return;
      }
      done(); return;
    }
    busy = true; top.leaving = true;
    setUnder(target, 1, BDUR + 'ms ' + BEASE); hfxBack(top, target);
    animate(top.el, 'translateX(0)', 'translateX(100%)', done, BDUR, BEASE);
  }
  function hfxBack(top, target) {
    var f = hfxStart(top, target); hfxSet(0); void stage.offsetWidth; hfxSet(1, BDUR + 'ms ' + BEASE);
    if (f.th) { hfxOpen([top.el, top.el.querySelector('[data-ch-root]')]); f.th.classList.add('dc-hdout'); }
  }

  function replaceAll(name, mode) {
    // mode 'instant' (tab switch) or 'back' (leave a deep screen for a tab that isn't underneath)
    var old = stack.slice(), top = old[old.length - 1];
    var e = makeEntry(name);
    if (mode === 'back' && top) {
      stack = [e, top]; old.forEach(function (o) { if (o !== top) dropEntry(o); });
      layout(); busy = true; top.leaving = true;
      setUnder(e, 0); setUnder(e, 1, DUR + 'ms ' + EASE);
      animate(top.el, 'translateX(0)', 'translateX(100%)', function () { stack = [e]; dropEntry(top); e.el.style.transform = ''; layout(); busy = false; });
      return;
    }
    stack = [e]; old.forEach(dropEntry); layout();
  }

  function go(name) {
    if (!window.DC_SCREENS[name]) { console.warn('No screen', name); return; }
    var shut = !!(window.keddieAccount && window.keddieAccount.locked && window.keddieAccount.locked());   // after Log out: nothing but Sign in and its Terms page, whoever asks (account.js)
    if (shut && name !== 'SignIn' && name !== 'Legal') name = 'SignIn';
    if (busy) { setTimeout(function () { go(name); }, 60); return; }
    var top = stack[stack.length - 1];
    if (shut && name === 'SignIn' && stack.length && stack[0].name !== 'SignIn') { replaceAll('SignIn', 'instant'); return; }   // no screen stays underneath to swipe back to
    if (top && top.name === name) { refresh(top); return; }
    var at = -1; for (var i = stack.length - 2; i >= 0; i--) if (stack[i].name === name) { at = i; break; }
    if (isSheet(name) || (top && isSheet(top.name) && at < 0 && !(isSlider(top.name) && OVER.indexOf(name) >= 0))) {
      // pages of the course sheet switch in place (the sheet animates its own pages)
      if (at >= 0) { popTo(at, isSheet(top.name)); return; }   // back from a full screen over a slider (Start a Round over Course Info) slides like any back
      if (top && isSheet(top.name)) { var t = stack.pop(); push(name, true); dropEntry(t); layout(); return; }
      push(name, !(isSlider(name) && top && !isSheet(top.name))); return;   // a slider opened from a real screen animates (HEADER RULE)
    }
    if (at >= 0) { popTo(at, isSheet(top.name)); return; }
    if (isTab(name)) { replaceAll(name, top && !isTab(top.name) ? 'back' : 'instant'); return; }
    push(name);
  }
  App.go = go;

  function screenFromHref(href) {
    if (!href) return null;
    var m = /(?:^|\/)([A-Za-z0-9_-]+)\.dc\.html(?:[?#].*)?$/.exec(href);
    return m && !/^[a-z]+:/i.test(href) ? m[1] : null;
  }
  function linkOf(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || !stage.contains(a)) return null;
    return screenFromHref(a.getAttribute('href'));
  }
  // Links to screens are caught first (window, capture phase, before any screen code), so the browser never follows
  // them: a screen may remove the tapped link while handling the tap (e.g. a dialog closing), which used to let the
  // browser load "X.dc.html" itself (404). We navigate once the screen's own handlers have run, unless a screen
  // blocked the click outright (screens swallow the click that ends a swipe, in the capture phase).
  function onCapture(e) {
    var name = linkOf(e); if (!name) return;
    var blocked = false, stop = e.stopPropagation, stopNow = e.stopImmediatePropagation, prevent = e.preventDefault;
    prevent.call(e);
    // a screen calling preventDefault() means "don't follow this link" (e.g. a tap that closes an open swipe row)
    e.preventDefault = function () { blocked = true; return prevent.call(e); };
    e.stopPropagation = function () { if (e.eventPhase === 1 && e.isTrusted) blocked = true; return stop.call(e); };
    e.stopImmediatePropagation = function () { if (e.eventPhase === 1 && e.isTrusted) blocked = true; return stopNow.call(e); };
    setTimeout(function () { if (!blocked || !e.isTrusted) go(name); }, 0);   // link clicks made by screen code (back.click() after a swipe) always go
  }
  // ---- Diagnostics (tap the myCaddie logo on Home 5 times quickly to switch on/off): shows where taps land
  var dbg = null, dbgLog = [], logoTaps = [], dbgTick = null, dbgCdb = '';
  function dbgOn() { try { return localStorage.getItem('mycaddie.debug') === '1'; } catch (e) { return false; } }
  function describe(el) {
    if (!el || !el.closest) return String(el && el.nodeName);
    var b = el.closest('button,a,[role=button]');
    var lab = b ? (b.getAttribute('aria-label') || (b.textContent || '').trim().slice(0, 18)) : '';
    var scr = el.closest('[data-screen]');
    return (b ? b.nodeName.toLowerCase() + ' "' + lab + '"' : el.nodeName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) + (scr ? ' @' + scr.getAttribute('data-screen') : '');
  }
  function dbgPaint() {
    if (!dbgOn()) { if (dbg) { dbg.remove(); dbg = null; ['dcrt', 'dcfx', 'dchd', 'dcsi', 'dcca', 'dcsc'].forEach(function (i) { var r0 = document.getElementById(i); if (r0) r0.remove(); }); } return; }
    if (!dbg) { dbg = document.createElement('div'); dbg.id = 'dcdbg'; document.body.appendChild(dbg); var rt = document.createElement('a'); rt.id = 'dcrt'; rt.href = 'rt.html'; rt.textContent = 'Rotation test'; document.body.appendChild(rt);
      var hd = document.createElement('button'); hd.id = 'dchd'; hd.className = 'dcgo'; hd.textContent = 'Hide test tools'; hd.style.top = 'calc(45% - 52px)'; document.body.appendChild(hd);
      hd.addEventListener('click', function () { try { localStorage.setItem('mycaddie.debug', '0'); } catch (e) {} dbgPaint(); });
      var fx = document.createElement('button'); fx.id = 'dcfx'; fx.textContent = 'Fix on/off'; document.body.appendChild(fx);
      fx.addEventListener('click', function () { try { localStorage.setItem('mycaddie.rotfix', rotFixOn() ? 'off' : 'on'); } catch (e) {} dbgPaint(); }); 
      // prototype entry points that no screen links to yet (David, 2026-12-13: Sign in / Create account to test Terms)
      [['dcsi', 'Sign in', 'SignIn'], ['dcca', 'Create account', 'CreateAccount']].forEach(function (d, i) {
        if (!window.DC_SCREENS[d[2]]) return;
        var bt = document.createElement('button'); bt.id = d[0]; bt.className = 'dcgo'; bt.textContent = d[1]; bt.style.top = 'calc(45% + ' + (104 + i * 52) + 'px)'; document.body.appendChild(bt);
        bt.addEventListener('click', function () { if (d[2] === 'SignIn' && window.keddieAccount && window.keddieAccount.signedIn()) window.keddieAccount.open(); else go(d[2]); });
      });
      // scorecard reading setup (scan server address + passphrase), see SCORECARD READING ADAPTER at the end of this file
      var sc = document.createElement('button'); sc.id = 'dcsc'; sc.className = 'dcgo'; sc.textContent = 'Scorecard setup'; sc.style.top = 'calc(45% + 208px)'; document.body.appendChild(sc);
      sc.addEventListener('click', function () { if (window.keddieScanSetup) window.keddieScanSetup(); dbgPaint(); }); }
    // The entry buttons sit mid-screen; show them only on Home so they never cover fields on other screens (David, 2026-12-16)
    if (!dbgTick) dbgTick = setInterval(function () { if (dbgOn()) dbgPaint(); else { clearInterval(dbgTick); dbgTick = null; } }, 600);
    // Course data check for My Round pars (design 06 asked, 2026-12-16): can the phone load the course file, and is the open round linked?
    if (!dbgCdb) { dbgCdb = 'cdb=…'; fetch((/courseDataUrl\(\) \{ return '([^']+)'/.exec(window.DC_SCREENS.Course.js) || [])[1], { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : Promise.reject('HTTP ' + r.status); })
      .then(function (d) { var n = 0; (d.clubs || []).forEach(function (c) { n += (c.courses || []).length; }); dbgCdb = 'cdb=ok(' + n + ')'; if (window.caches) caches.open('keddie-data').then(function (c) { return c.keys(); }).then(function (k) { dbgCdb += ' offline=' + k.length; }, function () {}); }, function (e) { dbgCdb = 'cdb=fail(' + e + ')'; }); }
    var rrCid = '-'; try { var dd = JSON.parse(localStorage.getItem('mycaddie.data') || '{}'), oid = localStorage.getItem('mycaddie.openRound'); (dd.rounds || []).forEach(function (r) { if (r.id === oid) rrCid = r.courseId || 'none'; }); } catch (e) {}
    var onHome = !stack.length || stack[stack.length - 1].name === 'Main';
    document.querySelectorAll('.dcgo').forEach(function (b) { b.style.display = onHome ? '' : 'none'; });
    // W383: nothing may cover the sign-up screens, which open from here (David's test 15c, 2026-12-27)
    var plain = !onHome && ['SignIn', 'CreateAccount', 'Legal'].indexOf(stack[stack.length - 1].name) >= 0;
    [dbg, document.getElementById('dcrt'), document.getElementById('dcfx')].forEach(function (b) { if (b) b.style.display = plain ? 'none' : ''; });
    var st = document.getElementById('stage'), meta = document.querySelector('meta[name=mycaddie-build]');
    dbg.textContent = [(meta ? meta.content.split('/ ')[1] : '') + ' inset=' + insetNow + '/' + insetBest + ' stTop=' + Math.round(st.getBoundingClientRect().top) + ' vvTop=' + (window.visualViewport ? Math.round(visualViewport.offsetTop) : '-') + ' sy=' + Math.round(window.scrollY) + ' mode=' + orientMode + ' win=' + innerWidth + 'x' + innerHeight + ' stage=' + st.clientWidth + 'x' + st.clientHeight + ' ang=' + devAngle() + ' top=' + (stack.length ? stack[stack.length - 1].name : '') + '\nscr=' + screen.width + 'x' + screen.height + ' o=' + ((screen.orientation && screen.orientation.type) || '-') + ' wo=' + window.orientation + ' vv=' + (window.visualViewport ? Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height) + '@' + visualViewport.scale.toFixed(2) : '-') + ' dpr=' + devicePixelRatio + ' sa=' + (navigator.standalone ? 1 : 0) + ' fix=' + (rotFixOn() ? 'on' : 'off') + ' rb=' + rebuilds + (window.keddieScanStatus ? ' ' + window.keddieScanStatus() : '') + (window.keddieMapStatus ? ' ' + window.keddieMapStatus() : '') + (window.keddieHolesStatus ? ' ' + window.keddieHolesStatus() : '') + (window.keddieWakeStatus ? '\n' + window.keddieWakeStatus() : '') + (window.keddieLockStatus ? ' ' + window.keddieLockStatus() : '') + (window.keddieTrackStatus ? ' ' + window.keddieTrackStatus() : '') + (window.keddiePhotoStatus ? ' ' + window.keddiePhotoStatus() : '') + (window.keddieAerialStatus ? ' ' + window.keddieAerialStatus() : '') + (window.keddieBarsStatus ? ' ' + window.keddieBarsStatus() : '') + (window.keddieAccount ? ' ' + window.keddieAccount.line() : '') + '\n' + window.keddiePics.status() + (window.keddieCardErr ? ' card=' + String(window.keddieCardErr).slice(0, 120) : '') + '\nrr ' + dbgCdb + ' cid=' + rrCid].concat(btnProbe()).concat(dbgLog).join('\n');
  }
  function fp(el) {
    if (!el || !el.getBoundingClientRect) return String(el && el.nodeName);
    var r = el.getBoundingClientRect();
    return el.nodeName.toLowerCase() + '[' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + '] ' + ((el.id ? '#' + el.id + ' ' : '') + (el.getAttribute('style') || '').replace(/\s+/g, ' ')).slice(0, 70);
  }
  function btnProbe() {
    var out = [];
    ['Close', 'Zoom in', 'Zoom out'].forEach(function (lab) {
      var b = document.querySelector('[data-screen] button[aria-label="' + lab + '"]'); if (!b) return;
      var r = b.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, at = document.elementFromPoint(cx, cy);
      out.push(lab + ' btn@' + Math.round(cx) + ',' + Math.round(cy) + ' hit=' + (at && b.contains(at) ? 'OK' : fp(at)));
    });
    return out;
  }
  function dbgEvent(e) {
    if (!dbgOn()) return;
    var p = e.touches && e.touches[0] ? e.touches[0] : (e.changedTouches && e.changedTouches[0]) || e;
    var x = Math.round(p.clientX), y = Math.round(p.clientY), at = document.elementFromPoint(x, y);
    if (e.type === 'click' || e.type === 'touchend') dbgLog.unshift('  target ' + fp(e.target) + (e.target && e.target.parentElement ? ' < ' + fp(e.target.parentElement) : ''));
    dbgLog.unshift(e.type + ' ' + x + ',' + y + (p.screenX != null ? ' s' + Math.round(p.screenX) + ',' + Math.round(p.screenY) : '') + ' t=' + describe(e.target) + (at !== e.target ? ' pt=' + describe(at) : '') + (e.defaultPrevented ? ' [prevented]' : ''));
    dbgLog = dbgLog.slice(0, 10); dbgPaint();
  }
  function logoTap(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-screen="Main"] [data-ch-title], [data-screen="Main"] h1') : null;
    if (!t) return;
    var now = Date.now(); logoTaps = logoTaps.filter(function (x) { return now - x < 2500; }); logoTaps.push(now);
    if (logoTaps.length >= 5) { logoTaps = []; try { localStorage.setItem('mycaddie.debug', dbgOn() ? '0' : '1'); } catch (x) {} dbgLog = []; dbgPaint(); }
  }

  // ---- Top inset guard (2026-12-15, David: logo and titles sometimes sat too close to the status bar, then snapped back).
  // Two iOS home-screen quirks can cause it: env(safe-area-inset-top) reads too small for a while after launch, and the
  // page stays panned up after the keyboard or a native picker closes. In portrait we keep the largest inset seen on this
  // phone and pin the stage to it, and we pan the page back to 0 whenever no keyboard is up.
  var insetProbe = null, insetNow = 0, insetBest = 0;
  try { localStorage.removeItem('mycaddie.insetTop'); } catch (e) {}
  function readInset() {
    if (!insetProbe) { insetProbe = document.createElement('div'); insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none'; document.body.appendChild(insetProbe); }
    return Math.round(insetProbe.getBoundingClientRect().height);
  }
  function topGuard() {
    var s = document.getElementById('stage'); if (!s) return;
    insetNow = readInset();
    // 2026-12-16 (build c82a1726acdd): pinning to the largest inset ever seen put every header ~62pt too low. With
    // status-bar-style "default" iOS starts the page BELOW the status bar and reports inset 0; a one-off 62 had been
    // stored (readout inset=0/62). The real 2026-12-15 cause was the splash colour, so trust the live inset again.
    if (insetNow > insetBest && insetNow < 80) insetBest = insetNow;
    s.style.top = '';
    var vv = window.visualViewport;
    if (!kbOpen && ((vv && vv.offsetTop) || window.scrollY || document.documentElement.scrollTop || document.body.scrollTop)) {
      window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0;
    }
  }
  function topGuardSoon() { topGuard(); setTimeout(topGuard, 350); setTimeout(topGuard, 1000); }

  // ---- Keyboard (iOS): when the on-screen keyboard is up, end the stage at the keyboard's top edge (sheets sit on it),
  // keep the page from panning, and stop drags outside a scrollable list from moving the whole screen.
  var kbOpen = false, kbAxis = null, kbY = 0, kbX = 0;
  // NATIVE APP (Capacitor shell in native/, 2026-12-20, David's recordings: New Note jumped and left Course Info panned,
  // Last name panned the whole You screen). The shell's Keyboard plugin (resize "none", scrolling off) stops the web view
  // from panning at all and reports the exact keyboard height the moment it starts to slide in (keyboardWillShow). So in
  // the app: no guessing and no tap-time pre-move (kbPre); kbUpdate runs at once with the real height and moves the sheet
  // or list together with the keyboard. The Home Screen web app (no window.Capacitor) keeps the code below unchanged.
  var NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()), nativeKb = 0;
  function kbUpdate() {
    var vv = window.visualViewport, s = document.getElementById('stage'); if (!vv || !s) return;
    var gap = NATIVE ? nativeKb : window.innerHeight - vv.height, ae = document.activeElement;
    // Third-party keyboards (David uses SwiftKey, 2026-12-16) may not shrink visualViewport: a focused text field on a touch
    // phone counts as "keyboard up" anyway, with an assumed keyboard of 45% of the screen.
    var typing = ae && s.contains(ae) && /^(INPUT|TEXTAREA)$/.test(ae.nodeName) && !/^(checkbox|radio|file|range|button|submit)$/i.test(ae.type || '') && matchMedia('(pointer: coarse)').matches;
    // Only after the field has been focused for 600 ms: the iOS keypad shrinks visualViewport a moment after focus, and
    // assuming 45% before then (2026-12-16, build 06873dc91779) scrolled Handicap far above the short number pad.
    if (!typing) typingSince = 0; else if (!typingSince) typingSince = Math.min(Date.now(), kbFocusAt || Date.now());
    // Number pads are always Apple's own (third-party keyboards never replace them) and do report: wait longer before guessing.
    var waitMs = typing && /^(decimal|numeric|tel)$/.test(ae.getAttribute('inputmode') || '') ? 1500 : 600;
    if (gap > 80 && typing) { try { localStorage.setItem('mycaddie.kbh.' + kbKind(ae), String(Math.round(gap))); } catch (e) {} }
    if (!typing) kbPreGap = 0;
    if (gap <= 80 && typing && kbPreGap && Date.now() - kbFocusAt < 60000) gap = kbPreGap;     // keep the guess we pre-moved for (no second move)
    else if (!NATIVE && gap <= 80 && typing && Date.now() - typingSince >= waitMs) gap = Math.round(window.innerHeight * 0.45);
    var open = gap > 80 && !sideways();
    kbGap = gap;
    if (open !== kbOpen) { kbOpen = open; s.classList.toggle('kb', open); if (!open) topGuardSoon(); }
    // Lift the screen only as far as the focused field needs to clear the keyboard (a search field at the top of a sheet
    // stays put, a note field at the bottom rises just above the keys); lists get the rest as bottom padding (--kb)
    var lift = 0, el = document.activeElement, field = open && el && s.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.nodeName);
    // iOS pans the whole page up while its keyboard slides in, and we used to snap the page back down and then move the
    // sheet or list up again: the screen jumped around before settling (David, 2026-12-17, build 42926abaf466). Hand the
    // pan over instead, in the same frame: the sheet (stage lift) or the field's list (scroll) takes the pan, the page goes
    // back to 0, so the field stays where iOS put it; later corrections glide (stage bottom transition).
    var pan = field ? Math.round(Math.max(vv.offsetTop || 0, window.scrollY || 0, document.documentElement.scrollTop || 0)) : 0;
    s.style.transition = 'bottom 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)';
    if (pan > 0) {
      if (el.closest('[aria-modal="true"]')) { s.style.transition = 'none'; s.style.bottom = Math.round(stageLift(s) + pan) + 'px'; s.getBoundingClientRect(); s.style.transition = 'bottom 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'; }
      else {
        for (var pn = el.parentElement; pn && pn !== s; pn = pn.parentElement) {
          var pcs = getComputedStyle(pn);
          if (pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') {
            kbPadOff(el); kbPadEl = pn; pn.classList.add('dc-kbpad'); pn.style.setProperty('--kbpad', pn.clientHeight + 'px');
            if (kbScrollEl !== pn) { kbScrollEl = pn; kbScrolled = 0; }
            pn.scrollTop += pan; break; // iOS's own choice of height: not ours to undo later (kbScrolled stays)
          }
        }
      }
      window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0;
      dbgNote('kb pan=' + pan);
    }
    if (field && el.closest('[aria-modal="true"]')) {
      var dlg = el.closest('[aria-modal="true"]'), isc0 = kbSheetScroller(el, dlg);
      if (isc0 && !el.closest('[data-kb-foot]')) kbFootHide(isc0, dlg);       // before measuring: the sheet gets shorter
      var cur = stageLift(s), bottom = el.getBoundingClientRect().bottom + cur, keysTop = window.innerHeight - gap;
      lift = Math.max(0, Math.min(gap, bottom + 16 - keysTop));
      // A short sheet sits on the keys whole (2026-12-16, build 115bc5431726: the Round Name sheet's field cleared the
      // keys but its Type tiles stayed hidden, so the sheet looked swallowed). Only when its top still stays on screen;
      // tall sheets keep the field-only lift above (a search field at the top of a sheet stays put).
      var r = dlg.getBoundingClientRect(), need = Math.min(gap, r.bottom + cur - keysTop);
      // A sheet whose body scrolls inside it (Start a Round since W105, app thread 14, 2026-12-19, route 6o) does not move up
      // when the stage is lifted: it gets SHORTER, so the field stayed behind the keys. Lift such a sheet whole onto the keys
      // and scroll its body so the field sits above the keys and above the sheet's own footer (Tee off).
      var isc = lift > 0 ? isc0 : null;
      if (isc) { lift = need; kbSheetNow = isc; }
      else if (need > lift && r.top + cur - need >= 60) lift = need;
    }
    // A sheet with a scrolling body moves in ONE step: no glide, and its body scrolls in the same frame (David, route 6s,
    // 2026-12-19: the glide followed by a separate scroll looked like the sheet moving around before it settled).
    if (kbSheetNow) { s.style.transition = 'none'; s.style.bottom = Math.round(lift) + 'px'; s.getBoundingClientRect(); kbSheetReveal(el, kbSheetNow, window.innerHeight - gap); kbSheetNow = null; s.style.transition = 'bottom 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'; }
    else s.style.bottom = lift ? Math.round(lift) + 'px' : '';
    s.style.setProperty('--kb', open ? Math.round(gap - lift) + 'px' : '0px');
    if (open && (vv.offsetTop || window.scrollY)) window.scrollTo(0, 0);
    // A field on the screen itself (not in a sheet), e.g. My Profile's Handicap (2026-12-16, build ccac5b41094b: it sat
    // behind the keys): the stage is pinned at the top, so lifting its bottom never moved such a field. Instead give its
    // scrolling list room at the end (.dc-kbpad, see index.html) and scroll the field to sit above the keys.
    kbPadOff(field && !lift ? el : null);
    if (field && !lift) {
      var sc = null;
      for (var n = el.parentElement; n && n !== s; n = n.parentElement) { var cs = getComputedStyle(n); if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') { sc = n; break; } }
      if (sc) {
        kbPadEl = sc; sc.classList.add('dc-kbpad'); sc.style.setProperty('--kbpad', sc.clientHeight + 'px');
        var over = el.getBoundingClientRect().bottom + 24 - (window.innerHeight - gap);
        // Scroll the field up to just above the keys; if it now sits higher than that (the keyboard turned out shorter,
        // or iOS scrolled the list itself on focus), scroll back down, but never past where the user had it.
        if (kbScrollEl !== sc) { kbScrollEl = sc; kbScrolled = 0; }
        // One smooth move once the keyboard has settled (2026-12-16, build 42b146503232: David found the Handicap scroll
        // "rocky": every visualViewport step of the keyboard animation jumped the list a little, up and back).
        clearTimeout(kbScrollT);
        kbScrollT = setTimeout(function kbScrollNow() {
          if (!kbOpen || document.activeElement !== el || kbScrollEl !== sc) return;
          if (Date.now() < kbAnimTill) { kbScrollT = setTimeout(kbScrollNow, kbAnimTill - Date.now() + 20); return; }
          var o = kbOver(el, sc), max = sc.scrollHeight - sc.clientHeight, t0 = sc.scrollTop, to = t0;
          if (o > 0) to = Math.min(max, t0 + o);
          else if (o < -80 && kbScrolled > 0) to = t0 - Math.min(-o - 16, kbScrolled);
          if (Math.abs(to - t0) < 2) return;
          kbScrolled += to - t0;
          kbAnimTill = Date.now() + 450;
          if (sc.scrollTo) sc.scrollTo({ top: to, behavior: 'smooth' }); else sc.scrollTop = to;
        }, NATIVE ? 0 : 160);                                                  // app: scroll WITH the keyboard (exact height)
      }
      dbgNote('kb gap=' + Math.round(gap) + ' over=' + Math.round(over || 0) + ' sc=' + (sc ? (sc.getAttribute('data-ch-scroll') || sc.nodeName) : '-'));
    }
  }
  // 2026-12-17 (app thread 09, build ba978c0c48e9 recordings): handing iOS's pan over WHILE the keyboard slid in still
  // jumped: iOS ignores scrollTo(0,0) during its keyboard animation, so the pan counted twice (Handicap shot up past the
  // keys and glided back; the Round Name sheet shot up, then dropped while the screen under it stayed panned). Now we
  // leave iOS alone until the keyboard has settled (150 ms without a visualViewport event, at least 600 ms after focus),
  // then hand the pan over in one frame and glide the last bit.
  // 2026-12-17 round 3 (app thread 09, phone recordings on 0f84e1113bb4): iOS's own pan is the jump. It pans as soon as a
  // field it focuses would end up behind the keyboard (Handicap shot up and stayed far above the keys; the Round Name sheet
  // bounced 3 times). So on the tap itself, before iOS focuses anything, we move the field above where the keyboard will be
  // (sheets: lift the stage; on-screen fields: scroll their list) and focus it ourselves. iOS then finds the field in view
  // and doesn't pan; the keyboard slides in under it; kbUpdate glides the last few px once the real height is known.
  // Keyboard height: the last one measured for that kind (text / number pad), saved in localStorage; else a guess.
  var kbTapX = 0, kbTapY = 0, kbTapT = 0, kbPreUntil = 0, kbPreGap = 0;
  // Sheets with a scrolling body (see kbUpdate): the scroller between the field and its sheet, and the scroll that shows the
  // field above the keys and above whatever sits under the scroller (the sheet's footer).
  var kbSheetNow = null;
  function kbSheetScroller(el, dlg) {
    for (var n = el.parentElement; n && n !== dlg.parentElement; n = n.parentElement) {
      var cs = getComputedStyle(n); if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') return n;
      if (n === dlg) break;
    }
    return null;
  }
  // A sheet with a scrolling body keeps its footer (Start a Round's Tee off) above the keys when it is lifted, and the footer
  // jumped around while the keyboard came up (David, route 6w, 2026-12-19). While the keyboard is up (#stage.kb) everything
  // in the sheet laid out below that body is hidden (data-kb-foot, index.html), so only the field sits on the keys.
  function kbFootHide(sc, dlg) {
    var old = document.querySelectorAll('[data-kb-foot]'), i; for (i = 0; i < old.length; i++) old[i].removeAttribute('data-kb-foot');
    var b = sc.getBoundingClientRect().bottom;
    for (var n = sc; n && n !== dlg; n = n.parentElement) {
      for (var x = n.nextElementSibling; x; x = x.nextElementSibling) {
        var r = x.getBoundingClientRect(); if (r.height > 0 && r.top >= b - 2) x.setAttribute('data-kb-foot', '');
      }
    }
  }
  function kbSheetReveal(el, sc, keysTop) {
    if (document.activeElement !== el) return;
    if (keysTop == null) keysTop = window.innerHeight - kbGap;
    var limit = Math.min(sc.getBoundingClientRect().bottom, keysTop) - 16, o = el.getBoundingClientRect().bottom - limit;
    if (o > 0) { sc.scrollTop += Math.ceil(o); dbgNote('kb sheet scroll ' + Math.round(o)); }
  }
  // KEYBOARD ON BUTTONS THAT OPEN A FIELD (app thread 14, 2026-12-19, route 6s/6v): iOS only shows the keyboard for a focus()
  // made inside the tap. Start a Round's "+" (Add a new name) shows its name field and focuses it 50 ms later, so the
  // keyboard never came. W117 focused a hidden proxy input on touchend: that failed on the phone (6v). Now (W122) a
  // window click listener runs after the canvas's own onClick, when React has already drawn the field (discrete
  // updates flush inside the click), and focuses the real field right there, inside the tap. Canvas buttons opt in with
  // data-kb-open="<field selector>" (or are listed here).
  var KBOPEN = '[data-kb-open], [data-with-add], [aria-label="Add a new name"]';
  var KBFIELD = '[aria-label="Add a playing partner"], [data-with-field] input';
  // The capture half notes the button's sheet/screen before React swaps the button out (it is detached by the bubble half).
  var kbOpenRoot = null, kbOpenSel = '';
  function kbOpenCap(e) {
    kbOpenRoot = null; var b = e.target && e.target.closest ? e.target.closest(KBOPEN) : null; if (!b || b.disabled) return;
    kbOpenSel = b.getAttribute('data-kb-open') || KBFIELD;
    kbOpenRoot = b.closest('[aria-modal="true"]') || b.closest('[data-screen]') || document;
  }
  function kbOpenClick(e) {
    var root = kbOpenRoot; kbOpenRoot = null; if (!root) return;
    var f = root.querySelector(kbOpenSel);
    if (!f || f === document.activeElement || f.disabled || !f.getClientRects().length) return;
    var s = document.getElementById('stage');
    if (s && !NATIVE && !sideways() && matchMedia('(pointer: coarse)').matches && localStorage.getItem('mycaddie.kbpre') !== 'off' && kbPreFocus(f, null, s)) return;
    try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); }
    dbgNote('kb open focus');
  }
  function kbKind(el) { return /^(decimal|numeric|tel)$/.test(el.getAttribute('inputmode') || '') || el.type === 'number' ? 'num' : 'txt'; }
  function kbGuess(el) {
    var k = kbKind(el), v = 0; try { v = +localStorage.getItem('mycaddie.kbh.' + k) || 0; } catch (e) {}
    if (v < 150 || v > window.innerHeight * 0.7) v = Math.round(window.innerHeight * (k === 'num' ? 0.38 : 0.44));
    return v;
  }
  function kbTapStart(e) { var t = e.touches && e.touches[0]; if (!t) return; kbTapX = t.clientX; kbTapY = t.clientY; kbTapT = Date.now(); }
  function kbPre(e) {
    var t = e.changedTouches && e.changedTouches[0], s = document.getElementById('stage'); if (!t || !s || NATIVE || sideways()) return;
    if (Math.abs(t.clientX - kbTapX) > 10 || Math.abs(t.clientY - kbTapY) > 10 || Date.now() - kbTapT > 700) return;
    var el = e.target && e.target.closest ? e.target.closest('input, textarea') : null;
    if (!el || !s.contains(el) || el === document.activeElement || el.disabled || el.readOnly) return;
    if (/^(checkbox|radio|file|range|button|submit|color|date|time|hidden)$/i.test(el.type || '')) return;
    if (!matchMedia('(pointer: coarse)').matches || localStorage.getItem('mycaddie.kbpre') === 'off') return;
    kbPreFocus(el, e, s);
  }
  // Lift the sheet / scroll the list so the field sits above the predicted keyboard, then focus it ourselves (no iOS pan).
  // Returns false when nothing had to move (the caller focuses normally). Used by kbPre (tap on a field) and kbOpenClick.
  function kbPreFocus(el, e, s) {
    var gap = kbGuess(el), keysTop = window.innerHeight - gap, r = el.getBoundingClientRect();
    if (r.bottom + 16 <= keysTop) return false;                                   // already clear of the keys: iOS won't pan
    var shift = Math.round(r.bottom + 24 - keysTop), dlg = el.closest('[aria-modal="true"]'), moved = false, revealSc = null;
    if (dlg && dlg.hasAttribute('data-pp-tall')) { kbPreUntil = Date.now() + 1800; kbPreGap = gap; kbFocusAt = Date.now(); kbOpen = true; s.classList.add('kb'); return false; }   // W468: "Who played?" grows upward instead (index.html), nothing to lift
    if (dlg) {
      var isc = kbSheetScroller(el, dlg);                                    // sheet with its own scrolling body: it shrinks (as kbUpdate)
      if (isc) { kbFootHide(isc, dlg); s.classList.add('kb'); }             // footer goes before we measure
      var cur = stageLift(s), lift = cur + shift, d = dlg.getBoundingClientRect(), need = Math.min(gap, d.bottom + cur - keysTop);
      if (isc) lift = need;
      else if (need > lift && d.top - (need - cur) >= 60) lift = need;       // a short sheet sits on the keys whole (as kbUpdate)
      lift = Math.min(gap, lift);
      s.style.transition = 'none'; s.style.bottom = Math.round(lift) + 'px'; s.getBoundingClientRect(); moved = true;
      revealSc = isc;                                                         // scrolled after focus (reveal needs the field focused)
    } else {
      for (var n = el.parentElement; n && n !== s; n = n.parentElement) {
        var cs = getComputedStyle(n);
        if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
          kbPadOff(el); kbPadEl = n; n.classList.add('dc-kbpad'); n.style.setProperty('--kbpad', n.clientHeight + 'px');
          var t0 = n.scrollTop; n.scrollTop = t0 + shift; kbScrollEl = n; kbScrolled = n.scrollTop - t0; moved = kbScrolled > 0; break;
        }
      }
    }
    if (!moved) return false;
    if (e && e.cancelable) e.preventDefault();                                   // no native focus (it would pan) and no ghost click
    kbPreUntil = Date.now() + 1800; kbPreGap = gap; kbFocusAt = Date.now();
    kbOpen = true; s.classList.add('kb');
    try { el.focus({ preventScroll: true }); } catch (x) { el.focus(); }
    // Route 6x (David, 2026-12-19): the body scroll used to wait for kbUpdate, a second move after the lift. Do it now.
    if (revealSc) kbSheetReveal(el, revealSc, keysTop);
    try { if (el.setSelectionRange && /^(text|search|tel|url|email|password|)$/i.test(el.type || '')) { var L = (el.value || '').length; el.setSelectionRange(L, L); } } catch (x) {}
    dbgNote('kb pre ' + kbKind(el) + ' gap=' + gap + ' shift=' + shift + (dlg ? ' sheet' : ' list'));
    return true;
  }
  // How far a field on the screen has to move up. On Sign in and Create account the big button below the field goes above the keys too
  // (W387, David, 2026-12-27: "the create account button hides under the keyboard"), as long as the field stays clear of the back button.
  function kbOver(el, sc) {
    var keys = window.innerHeight - kbGap, r = el.getBoundingClientRect(), o = r.bottom + 24 - keys;
    if (!el.closest('[data-screen="SignIn"], [data-screen="CreateAccount"]')) return o;
    var all = sc.querySelectorAll('a, button'), i, b, m;
    for (i = 0; i < all.length; i++) {
      b = all[i].getBoundingClientRect();
      if (b.height >= 50 && b.width > sc.clientWidth * 0.6 && b.top > r.bottom) { m = b.bottom + 16 - keys; if (m > o && r.top - m >= 130) o = m; break; }
    }
    // The headline would slide under the back button: it fades out until the keyboard closes (index.html)
    var h = sc.querySelector('h1'); if (h && o > 2 && h.getBoundingClientRect().top - o < 110) sc.setAttribute('data-kb-tight', '');
    return o;
  }
  // App only: the Keyboard plugin's window events (see NATIVE above). iOS's bar with arrows and tick over the keys: off
  // everywhere since W400.
  function kbNative() {
    window.addEventListener('keyboardWillShow', function (e) {
      nativeKb = Math.max(0, Math.round(+e.keyboardHeight || 0)); clearTimeout(kbT); kbUpdate(); setTimeout(kbUpdate, 80);
      dbgNote('kb native ' + nativeKb);
    });
    window.addEventListener('keyboardWillHide', function () { nativeKb = 0; clearTimeout(kbT); kbUpdate(); });
    try {
      var C = window.Capacitor, K = (C.Plugins && C.Plugins.Keyboard) || (C.registerPlugin && C.registerPlugin('Keyboard'));
      if (K && K.setAccessoryBarVisible) {
        // W400 (David, 2026-12-30: "treat this the same everywhere"; replaces W395's on and off per field): no bar over any keyboard.
        // One-line fields: the return key closes the keyboard. Notes: return is a new line; one swipe down closes sheet and keyboard and saves (David's card pick, 2026-12-30).
        var line = function (t) { return !!t && t.tagName === 'INPUT' && !/^(checkbox|radio|file|range|button|submit)$/i.test(t.type || ''); };
        try { Promise.resolve(K.setAccessoryBarVisible({ isVisible: false })).catch(function () {}); } catch (e) {}
        document.addEventListener('keydown', function (e) { var t = e.target; if (e.key === 'Enter' && !e.isComposing && line(t)) setTimeout(function () { if (document.activeElement === t) t.blur(); }, 0); }, true);
      }
    } catch (e) {}
  }
  function kbSoon() { kbLastEv = Date.now(); clearTimeout(kbT); kbT = setTimeout(kbTick, 160); }
  function kbTick() {
    var wait = Math.max(kbLastEv + 150, kbFocusAt + 600) - Date.now();
    if (wait > 0) { clearTimeout(kbT); kbT = setTimeout(kbTick, wait + 10); return; }
    kbUpdate();
  }
  var kbT = 0, kbLastEv = 0, kbFocusAt = 0;
  // The stage's real lift right now (mid-transition too), not its target style value.
  function stageLift(s) { return Math.max(0, Math.round(window.innerHeight - s.getBoundingClientRect().bottom)); }
  var kbPadEl = null, kbScrollEl = null, kbScrolled = 0, typingSince = 0, kbScrollT = 0, kbGap = 0, kbAnimTill = 0;
  function kbPadOff(keep) {
    if (!keep) { kbScrollEl = null; kbScrolled = 0; }
    if (!kbPadEl || (keep && kbPadEl.contains(keep))) return;
    kbPadEl.classList.remove('dc-kbpad'); kbPadEl.removeAttribute('data-kb-tight'); kbPadEl.style.removeProperty('--kbpad'); kbPadEl = null;
  }
  function scrollerFor(el, axis, delta) {
    for (; el && el !== document.body; el = el.parentElement) {
      var cs = getComputedStyle(el), ov = axis === 'y' ? cs.overflowY : cs.overflowX;
      if (ov !== 'auto' && ov !== 'scroll') continue;
      if (axis === 'y') {
        if (el.scrollHeight <= el.clientHeight + 1) continue;
        if (delta > 0 && el.scrollTop <= 0) return null;                                        // at the top, pulling down
        if (delta < 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return null;     // at the end, pushing up
        return el;
      }
      if (el.scrollWidth > el.clientWidth + 1) return el;
    }
    return null;
  }
  function kbStart(e) { if (!kbOpen || !e.touches[0]) return; kbAxis = null; kbX = e.touches[0].clientX; kbY = e.touches[0].clientY; }
  function kbMove(e) {
    if (!kbOpen || !e.touches[0] || e.touches.length > 1) return;
    var dx = e.touches[0].clientX - kbX, dy = e.touches[0].clientY - kbY;
    if (!kbAxis) { if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return; kbAxis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x'; }
    if (kbAxis === 'y' && !scrollerFor(e.target, 'y', dy) && e.cancelable) e.preventDefault();
    kbX = e.touches[0].clientX; kbY = e.touches[0].clientY;
  }
  // ---- Dictation (iOS): log what the speech recogniser does to the readout, and make sure stop() always ends it
  // (iOS sometimes never fires 'end', which left the mic stuck on)
  function dbgNote(msg) { if (!dbgOn()) return; dbgLog.unshift(msg); dbgLog = dbgLog.slice(0, 10); dbgPaint(); }
  (function () {
    var SR0 = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR0) return;
    function SR() {
      var r = new SR0(), ended = false, endT = 0;
      ['start', 'audiostart', 'speechstart', 'speechend', 'audioend', 'nomatch'].forEach(function (t) { r.addEventListener(t, function () { dbgNote('speech ' + t); }); });
      r.addEventListener('result', function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; dbgNote('speech result "' + t.slice(-40) + '"'); });
      r.addEventListener('error', function (e) { dbgNote('speech error ' + (e && e.error)); });
      r.addEventListener('end', function () { ended = true; clearTimeout(endT); dbgNote('speech end'); });
      // iOS repeats earlier words in later results (each new result can hold the whole text so far), which the screens
      // add up into duplicated text. Hand the screens a cleaned list: a result that the next one already contains is dropped.
      var userResult = null;
      r.onresult = function (e) {
        if (!userResult) return;
        var list = [];
        for (var i = 0; i < e.results.length; i++) list.push({ t: e.results[i][0].transcript, f: e.results[i].isFinal });
        var norm = function (x) { return String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
        var out = [];
        list.forEach(function (it) {
          var n = norm(it.t); if (!n) return;
          while (out.length && n.indexOf(norm(out[out.length - 1].t)) === 0) out.pop();     // new one repeats the previous: keep the new one
          if (out.length && norm(out[out.length - 1].t).indexOf(n) === 0) return;            // previous already holds it
          out.push(it);
        });
        var res = out.map(function (it) { var alt = [{ transcript: it.t, confidence: 1 }]; alt.isFinal = it.f; return alt; });
        try { userResult.call(r, { results: res, resultIndex: Math.max(0, res.length - 1), type: 'result' }); } catch (err) { console.error(err); }
      };
      Object.defineProperty(r, 'onresult', { configurable: true, get: function () { return userResult; }, set: function (f) { userResult = f; } });
      var stop0 = r.stop.bind(r), abort0 = r.abort.bind(r);
      r.stop = function () {
        dbgNote('speech stop()'); try { stop0(); } catch (e) {}
        clearTimeout(endT);
        endT = setTimeout(function () { if (ended) return; try { abort0(); } catch (e) {} ended = true; dbgNote('speech end (forced)'); if (typeof r.onend === 'function') r.onend(new Event('end')); }, 1200);
      };
      return r;
    }
    window.SpeechRecognition = SR; window.webkitSpeechRecognition = SR;
  })();
  function start() {
    stage = document.getElementById('stage');
    orient();
    // focus() on a field that is still sliding in made the browser scroll clipped (overflow: hidden) boxes to reveal it, so a whole
    // sheet or page jumped up for a moment (New note, 2026-12-13). Screens' focus() calls never scroll, and clipped boxes snap back.
    (function () {
      var of = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function (o) { if (stage && stage.contains(this) && !(o && o.preventScroll === false)) return of.call(this, Object.assign({}, o || {}, { preventScroll: true })); return of.apply(this, arguments); };
      document.addEventListener('scroll', function (e) {
        var t = e.target; if (!t || t.nodeType !== 1 || !stage || !stage.contains(t) && t !== stage) return;
        var cs = getComputedStyle(t);
        if (t.scrollTop && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) t.scrollTop = 0;
      }, true);
    })();
    window.addEventListener('resize', orientSoon); window.addEventListener('resize', topGuardSoon); window.addEventListener('pageshow', topGuardSoon); document.addEventListener('visibilitychange', function () { if (!document.hidden) topGuardSoon(); }); document.addEventListener('focusout', function () { setTimeout(topGuardSoon, 50); }, true); topGuardSoon(); setTimeout(topGuard, 2500); if (window.visualViewport) { visualViewport.addEventListener('resize', kbSoon); visualViewport.addEventListener('scroll', kbSoon); } document.addEventListener('touchstart', kbStart, { capture: true, passive: true }); document.addEventListener('touchstart', kbTapStart, { capture: true, passive: true }); document.addEventListener('touchend', kbPre, { capture: true, passive: false }); window.addEventListener('click', kbOpenCap, true); window.addEventListener('click', kbOpenClick, false); document.addEventListener('touchstart', edgeStart, { capture: true, passive: true }); document.addEventListener('touchmove', edgeMove, { capture: true, passive: false }); document.addEventListener('touchend', function () { edgeT = null; }, { capture: true, passive: true }); document.addEventListener('touchmove', kbMove, { capture: true, passive: false }); document.addEventListener('focusout', function () { setTimeout(kbUpdate, 50); }); document.addEventListener('focusin', function () { kbFocusAt = Date.now(); kbSoon(); setTimeout(kbTick, 700); setTimeout(kbTick, 1600); }); if (NATIVE) kbNative(); window.addEventListener('resize', settle); lastDims = innerWidth + 'x' + innerHeight; window.addEventListener('orientationchange', function () { setTimeout(orient, 50); setTimeout(orient, 400); });
    new MutationObserver(function () { if (sideways()) orientSoon(); }).observe(stage, { childList: true, subtree: true });
    window.addEventListener('click', onCapture, true);
    window.addEventListener('click', logoTap, true);
    ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture', 'click'].forEach(function (t) { window.addEventListener(t, dbgEvent, { capture: true, passive: true }); });
    window.addEventListener('click', function (e) { if (dbgOn()) setTimeout(function () { dbgLog[0] = (dbgLog[0] || '') + (e.defaultPrevented ? ' [prevented later]' : ''); dbgPaint(); }, 0); }, false);
    window.addEventListener('resize', function () { setTimeout(dbgPaint, 100); }); setInterval(function () { if (dbg) dbgPaint(); }, 1000);
    setTimeout(dbgPaint, 500);
    var first = (location.hash || '').replace('#', '');
    go(window.DC_SCREENS[first] ? first : (CFG.start || 'Main'));
    var sp = document.getElementById('splash'); if (sp) { sp.style.opacity = '0'; setTimeout(function () { sp.remove(); }, 300); }
  }
  // the photos come first (PHOTO STORE): normally a few hundredths of a second. If they were late, the open screen is drawn again with them
  function boot() { window.keddiePics.start(function (late) { start(); if (late) window.keddiePics.whenReady.then(function () { var t = stack[stack.length - 1]; if (t && t.name !== 'RoundHole') App.refresh(); }); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

// ==== SCREEN ON IN ROUND MODE (app thread 18, 2026-12-22) ============================================================
// While round mode (RoundHole) is open, the screen stays on for some minutes after the last touch; after that the phone locks as usual.
// Settings > Keep screen on (David, 2026-12-22): mycaddie.data settings.awakeMin = minutes, 0 = off, -1 = the whole round, missing = 3.
// When we let go, the phone's own Auto-Lock time starts from zero (David measured 1:30 at "1 minute", 2026-12-23). A web page can't read that
// time, so we let go 30 s early: 30 s is the shortest iOS choice, so with that setting the total is what was picked, with a longer one it is longer.
// The system drops the lock whenever the app goes to the background; coming back counts as a touch.
// iOS grants the FIRST request only right after a tap (WebKit "transient activation"); after one grant later requests pass without a tap.
// So the first tap anywhere in the app asks once and lets go again. Before that, round mode asked seconds after the Tee off tap and was
// refused, and the phone locked after 30 s (David's test, 9e). Diagnostics readout: wake=<now> ok=<granted> no=<refused, last reason> lost=<seconds held when the system took it>.
(function () {
  var DEFAULT_MIN = 3, AUTOLOCK_MS = 30000, last = Date.now(), lock = null, asking = false, primed = false, since = 0, okN = 0, noN = 0, why = '', lost = '';
  // The native apps ask the phone directly (plugin KeddieAwake in native/): iOS refuses navigator.wakeLock there (David's phone, 2026-12-23).
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieAwake') && C.Plugins && C.Plugins.KeddieAwake;
  if (own) own.set({ on: false }).catch(function () {});   // screens reloaded while it was on: start from "may lock"
  function request() {
    if (!own) return navigator.wakeLock.request('screen');
    return own.set({ on: true }).then(function (r) {
      if (!r || !r.on) throw new Error('refused');
      return { addEventListener: function () {}, release: function () { return own.set({ on: false }); } };
    });
  }
  window.keddieWakeStatus = function () { return 'wake=' + (!own && !navigator.wakeLock ? 'unsupported' : lock ? 'on' : 'off') + (own ? '(native)' : '') + ' ok=' + okN + ' no=' + noN + (why ? '(' + why + ')' : '') + (lost ? ' lost=' + lost : ''); };
  if (!own && !navigator.wakeLock) return;
  function awakeMs() {
    var m; try { m = (JSON.parse(localStorage.getItem('mycaddie.data') || '{}').settings || {}).awakeMin; } catch (e) {}
    if (typeof m !== 'number' || !isFinite(m)) m = DEFAULT_MIN;
    return m < 0 ? Infinity : Math.max(0, m * 60000 - AUTOLOCK_MS);
  }
  function wanted() {
    var app = window.DCApp;
    return !document.hidden && !!app && app.stack().indexOf('RoundHole') >= 0 && Date.now() - last < awakeMs();
  }
  function check() {
    if (!wanted()) { if (lock) { var l = lock; lock = null; l.release().catch(function () {}); } return; }
    if (!lock) ask();
  }
  function ask() {
    if (asking) return;
    asking = true;
    request().then(function (l) {
      asking = false; lock = l; primed = true; okN++; since = Date.now();
      l.addEventListener('release', function () { if (lock === l) { lock = null; if (!document.hidden) lost = Math.round((Date.now() - since) / 1000) + 's'; } });
      check();   // not in round mode (first tap in the app, or closed while we were asking): lets go again
    }, function (e) { asking = false; noN++; why = (e && e.name) || 'error'; });   // refused (no tap yet, low battery): the next check or tap tries again
  }
  function touched() { last = Date.now(); if (!primed && !document.hidden) ask(); check(); }
  ['touchend', 'click'].forEach(function (t) { window.addEventListener(t, touched, { capture: true, passive: true }); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) check(); else touched(); });
  setInterval(check, 1000);
})();

// ==== STATUS BAR ABOVE A DARK HEADER (W300, app thread 19, 2026-12-23) ==============================================
// Round mode can have a dark header (Settings: "Round mode: dark header"); it says so with data-hole-header="dark".
// While that header is on top, the page behind the screen takes its colour, and everything is put back afterwards.
//   Web app: iOS 26 tints the status bar from the colour at the top of the page (see #stage in index.html). Whether the clock turns
//   white is up to iOS; a web page can't set it.
//   Native apps: Capacitor's built-in SystemBars plugin switches the clock and battery to white ("DARK" = for dark backgrounds).
// With a light header nothing here changes anything.
(function () {
  var C = window.Capacitor, bars = C && C.isPluginAvailable && C.isPluginAvailable('SystemBars') && C.Plugins && C.Plugins.SystemBars, now = '', dark = '';
  function wanted() {
    var app = window.DCApp, name = app && app.activeName(), el = name && app.layerOf(name), h = el && name === 'RoundHole' && el.querySelector('header[data-hole-header="dark"]');
    // Screens with a course picture up to the top edge ([data-dark-top]: Play W372, Sign in, Create account, Public profile W374/W375). Not while Play's Add a Past Round is open over it
    // Add a Past Round has its own picture (W394): it decides while it is open; its course search is light
    var add = el && name === 'Play' && el.querySelector('[data-add-screen]');
    if (add) h = !add.querySelector('[data-pick-page]') && add.querySelector('[data-dark-top]');
    else if (!h && el) { var pg = name === 'Play' && el.querySelector('[data-progress-page]'), tf = pg && getComputedStyle(pg).transform; h = (!tf || tf === 'none' || new DOMMatrix(tf).m41 === 0) && el.querySelector('[data-dark-top]'); }
    if (!h) return '';
    // A box that is see-through itself (tee off scene, W397) names its colour in the attribute, or gets the scene's brown sky (W386)
    var bg = getComputedStyle(h).backgroundColor;
    return /^(transparent|rgba\(.*,\s*0\))$/.test(bg) ? (/^#/.test(h.getAttribute('data-dark-top') || '') ? h.getAttribute('data-dark-top') : h.getAttribute('data-top-colour') || '#4A3531') : bg;
  }
  // W515: the hole maps fade to the top (round mode and Course Overview). A light fade names its colour in data-light-top; the clock stays black
  function light() { var app = window.DCApp, name = app && app.activeName(), el = (name === 'RoundHole' || name === 'Course') && app.layerOf(name), h = el && !el.querySelector('[data-dark-top]') && el.querySelector('[data-light-top^="#"]'); return h ? h.getAttribute('data-light-top') : ''; }
  function check() {
    // Background trial (Settings, prototype area; KEDDIE BACKGROUND v1 in every board): #stage follows --k-app-bg by itself, the theme colour is set here
    var d = wanted(), c = d || light(), m = document.querySelector('meta[name="theme-color"]'), base = getComputedStyle(document.documentElement).getPropertyValue('--k-app-bg').trim() || '#FFFFFF';
    if (m && m.getAttribute('content') !== (c || base)) m.setAttribute('content', c || base);
    if (c === now) return;
    var was = dark, s = document.getElementById('stage'); now = c; dark = d;
    document.body.style.backgroundColor = c; if (s) s.style.backgroundColor = c;
    if (bars && !was !== !d) bars.setStyle({ style: d ? 'DARK' : 'DEFAULT' }).catch(function () {});
  }
  ['touchend', 'click'].forEach(function (t) { window.addEventListener(t, function () { setTimeout(check, 60); }, { capture: true, passive: true }); });
  setInterval(check, 250);
})();

// ==== PULLED DOWN AT THE TOP (David, 2026-12-28 W390, 2026-12-29 W392) ================================================
// iOS lets a screen be pulled down past its top. The scroller's own background then moves down with the content (David's phone: the white strip came
// down and the page's sand showed above it), so the colour has to come from three places at once while pulled, see [data-pulled] in index.html:
// the strip behind the header moves with the content, sand starts below it, and whatever shows above is the screen behind the scroller in the card colour.
// Set as soon as a finger starts to pull down at the top, before iOS moves anything, so no sand flashes.
// Pull to refresh (ptrMount in the boards) moves the scroller itself and holds it down while its ring spins, after the finger is gone: the colours stay until
// it is back in place (W399, David, 2026-12-30: a sand strip behind the clock during the spin).
(function () {
  var y0 = 0, at = null;
  function set(el, on) {
    var p = el.parentElement; if (!p || on === el.hasAttribute('data-pulled')) return;
    if (on) { var own = getComputedStyle(el).backgroundColor; el.style.setProperty('--pull-bg', own === 'rgba(0, 0, 0, 0)' ? getComputedStyle(p).backgroundColor : own); }   // what the page has below its header
    else el.style.removeProperty('--pull-bg');
    el.toggleAttribute('data-pulled', on); p.toggleAttribute('data-pulled-behind', on);
  }
  function down(el) { var t = getComputedStyle(el).transform; return t && t !== 'none' && new DOMMatrixReadOnly(t).m42 > 0.5; }
  function rest(el, until) {   // off once the scroller is back in place, at the latest after 4 s; a new pull on it takes over
    if (el === at) return;
    if (el.isConnected && down(el) && Date.now() < until) setTimeout(function () { rest(el, until); }, 50);
    else if (el.scrollTop >= 0) set(el, false);
  }
  window.addEventListener('touchstart', function (ev) {
    at = ev.touches.length === 1 && ev.target.closest ? ev.target.closest('[data-ch-scroll]') : null; y0 = at ? ev.touches[0].clientY : 0;
  }, { capture: true, passive: true });
  window.addEventListener('touchmove', function (ev) {
    if (at && at.scrollTop <= 0 && ev.touches[0].clientY > y0) set(at, true);
  }, { capture: true, passive: true });
  ['touchend', 'touchcancel'].forEach(function (t) { window.addEventListener(t, function () {
    var el = at; at = null; if (el && el.scrollTop >= 0) rest(el, Date.now() + 4000);   // still pulled: the scroll back to 0 clears it
  }, { capture: true, passive: true }); });
  document.addEventListener('scroll', function (ev) {
    var el = ev.target; if (!el || el.nodeType !== 1 || !el.hasAttribute('data-ch-scroll')) return;
    if (el.scrollTop < 0) set(el, true); else if (el.scrollTop > 0 || (el !== at && !down(el))) set(el, false);
  }, { capture: true, passive: true });
})();

// ==== HOME SWIPE IN ROUND MODE (David, 2026-12-29, W393) =============================================================
// The score sheet is pulled up right above the iPhone's home bar, and that closed the app by accident. While round mode is on top, the iPhone app asks iOS
// to give the first swipe from the bottom edge to the app (plugin KeddieHomeSwipe in native/); leaving the app then takes a second swipe.
// Web app: iOS offers nothing like it to web pages.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieHomeSwipe') && C.Plugins && C.Plugins.KeddieHomeSwipe, now = null;
  if (!own) return;
  function check() {
    var on = !!window.DCApp && window.DCApp.activeName() === 'RoundHole';
    if (on === now) return;
    now = on; own.set({ twice: on }).catch(function () { now = null; });
  }
  setInterval(check, 300); check();
})();

// ==== LOCK SCREEN SCORING (David, 2026-12-26, W319) ==================================================================
// iPhone app only (plugin KeddieLock in native/, iOS 17 or newer): while a round is open, a card on the lock screen takes score and putts.
// Switch: Settings > Features > "Lock screen scoring" (settings.features.lockCard, missing = on).
// This block carries the round both ways and always in this order: fetch what was saved on the card, put it into the round, send the round back.
//   - A hole that already has a score in the app is never changed from the card, and each save is taken from the card once, known by its time
//     (localStorage 'keddie.lockDone', stored right beside the rounds), so a score removed in the app stays removed. The card keeps its own copy until the round is over, so a crash loses nothing.
//   - Holes are written by round mode's own persist(), so there is one place that knows how a round is stored.
//   - The card never asks for the tee shot, so it stays empty (David, 2026-12-26); a par 3 gets its Green from the numbers as usual.
// The card goes away when the round is saved, signed or discarded, 16 hours after the start, or with the switch off. Pausing keeps it.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieLock') && C.Plugins && C.Plugins.KeddieLock;
  if (!own) return;
  var DONE = 'keddie.lockDone', KEYS = ['mycaddie.data', 'mycaddie.nextRound', 'mycaddie.liveHole'], running = false, again = false, timer = 0, state = 'off', err = '';
  window.keddieLockStatus = function () { return 'lock=' + state + (err ? '(' + err + ')' : ''); };
  function get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function scored(h) { return h && h.score != null; }
  // Hole numbers F to L in the order played: from = the first hole played, if the round didn't start on F (W398)
  function playOrder(F, L, from) {
    var a = [], n; from = from > F && from <= L ? from : F;
    for (n = from; n <= L; n++) a.push(n);
    for (n = F; n < from; n++) a.push(n);
    return a;
  }
  // The hole after the last one with a score, holes in the order played; at the end the ones that were skipped. null = every hole has a score
  function nextHole(holes, first) {
    var open = holes.filter(function (h) { return h.score == null; }), last = -1;
    holes.forEach(function (h, i) { if (h.score != null) last = i; });
    if (!open.length) return null;
    if (last < 0) return open.some(function (h) { return h.n === first; }) ? first : open[0].n;
    return (holes[last + 1] || open[0]).n;   // everything after the last score is open
  }
  // The open round, by the same rules as "Continue" on Play (liveRound), or null when there should be no card
  function openRound() {
    var data = get('mycaddie.data') || {}, f = (data.settings || {}).features || {}, nr = get('mycaddie.nextRound'), c = nr && nr.course, t = c ? Date.parse(nr.at || '') : NaN;
    if (f.lockCard === false || f.roundMode === false || isNaN(t) || Date.now() - t > 16 * 36e5) return null;   // same rules in LOCATION WHILE LOCKED below
    var id = 'l' + t, lh = get('mycaddie.liveHole') || {}, rec = (data.rounds || []).find(function (r) { return r && r.id === id; });
    if (lh.id !== id || (rec && rec.complete) || (!rec && (lh.had || Date.now() - t > 2 * 36e5))) return null;
    if (rec && rec.pars && window.DCApp && window.DCApp.activeName() !== 'RoundHole') return null;   // "Save round" was tapped (it writes pars); only signing is left
    var F = (Number(nr.start) || 0) + 1, L = Math.min(18, F - 1 + (Number(nr.holes) || 18)), pars = Array.isArray(c.pars) && c.pars.length ? c.pars : [4], holes = [];
    playOrder(F, L, Number(nr.from)).forEach(function (n) { var h = rec && rec.holes && rec.holes[n - F]; holes.push({ n: n, par: pars[(n - 1) % pars.length] || 4, score: scored(h) ? h.score : null }); });
    var done = get(DONE);
    return { id: id, first: lh.hole || holes[0].n, holes: holes, taken: done && done.id === id ? done.taken : [] };
  }
  // Puts the card's holes into the round. Returns false only if they could not be stored, so the card keeps them
  function merge(saves) {
    var nr = get('mycaddie.nextRound'), id = nr && nr.course ? 'l' + Date.parse(nr.at || '') : '', mine = saves.filter(function (s) { return s && s.round === id; });
    if (!mine.length) return true;
    var data = get('mycaddie.data') || {}, rec = (data.rounds || []).find(function (r) { return r && r.id === id; }), done = get(DONE), at = 0, put = [];
    if (rec && rec.complete) return true;
    if (!done || done.id !== id) done = { id: id, taken: [] };
    mine = mine.filter(function (s) { return done.taken.indexOf(s.at) < 0; }).reverse();   // newest first, in case a hole was saved twice
    if (!mine.length) return true;
    var round = window.DCApp.logic('RoundHole');
    if (round.roundId() !== id) return true;
    var scores = Object.assign({}, round.state.scores), det = Object.assign({}, round.state.det);
    mine.forEach(function (s) {
      if (s.hole < round.F || s.hole > round.L || scores[s.hole] != null) return;
      var p3 = round.PARS[s.hole - 1] === 3, g = round.greenFill({ hole: s.hole, pick: s.score, putts: s.putts, pu: false, tee: null, gOff: false });
      scores[s.hole] = s.score; at = Math.max(at, s.at || 0); put.push(s.hole);
      det[s.hole] = { putts: s.putts, tee: null, teeGreen: p3 ? g.tee || null : null, gAuto: p3 && !!g.gAuto, gOff: false, cnt: {}, pu: false };
    });
    if (put.length) {
      var was = rec && rec.lastAt || 0, holes = [];
      playOrder(round.F, round.L, Number(nr.from)).forEach(function (n) { holes.push({ n: n, score: scores[n] == null ? null : scores[n] }); });
      round.state.hole = nextHole(holes, holes[0].n) || round.state.hole;
      round.persist(scores, det);
      if (round._full) { err = 'storage full'; return false; }
      if (at) round.upRec(function (r) { r.lastAt = Math.max(was, at); });   // when it was scored, not when keddie was opened (time played)
    }
    done.taken = done.taken.concat(mine.map(function (s) { return s.at; }));
    try { localStorage.setItem(DONE, JSON.stringify(done)); } catch (e) {}
    if (put.length) window.DCApp.refresh();
    return true;
  }
  function sync() {
    if (running) { again = true; return; }
    running = true; again = false; clearTimeout(timer);
    own.saves().then(function (r) {
      var kept = merge((r && r.saves) || []), round = openRound();
      if (!round && !kept) return null;
      return own.set({ round: round }).then(function (a) { state = (a && a.card) || (round ? 'on' : 'off'); if (kept) err = ''; });
    }).catch(function (e) { err = String((e && e.message) || e).slice(0, 60); }).then(function () { running = false; if (again) soon(0); });
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(sync, ms); }
  // Every change of the round ends in one of these keys. Taps cover moving between screens (Save round leads to My Round)
  ['setItem', 'removeItem'].forEach(function (m) {
    var real = Storage.prototype[m];
    Storage.prototype[m] = function (k) { var out = real.apply(this, arguments); if (this === window.localStorage && KEYS.indexOf(String(k)) >= 0) soon(120); return out; };
  });
  window.addEventListener('click', function () { if (!running) soon(600); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', sync);
  if (own.addListener) own.addListener('saved', sync);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { soon(0); }); else soon(0);
})();

// ==== SCORECARD READING ADAPTER (thread "Add real scorecard reading", 2026-12-16) =====================================
// The canvas screens (Add a Past Round: readScan, My Round: readPhoto) ask window.claude.use('sample') for a reader with
// limits() and json(prompt, { images: [file], signal }). The Design canvas provides that itself; the phone app doesn't,
// so this block provides the same API and forwards the photo to the Keddie scan server (a Cloudflare Worker holding the
// Anthropic API key; source in _build/scan-worker). ONE LOAD POINT: swapping the server only changes this block.
// Setup lives in localStorage 'keddie.scan' = { url, pass }, entered once via the diagnostics readout ("Scorecard setup").
// Not set up = use() returns null, so the screens keep their simulated read with its "Sample scores used" note.
(function () {
  var KEY = 'keddie.scan', MAX_EDGE = 2576, MAX_TOKENS = 4784, TIMEOUT_MS = 120000, last = '';
  function cfg() { try { var c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.url && c.pass ? c : null; } catch (e) { return null; } }
  function fail(code) { var e = new Error('scan: ' + code); e.code = code; return e; }
  // Shrink and re-encode as JPEG: keeps uploads small and turns iPhone HEIC photos into a type the API accepts.
  function toJpeg(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        // As large as Claude reads it (high-res tier: long edge <= 2576 px and ceil(w/28)*ceil(h/28) <= 4784 visual tokens), so small handwriting keeps its detail
        var w0 = img.naturalWidth, h0 = img.naturalHeight, s = Math.min(1, MAX_EDGE / Math.max(w0, h0), Math.sqrt(MAX_TOKENS * 784 / (w0 * h0))), c = document.createElement('canvas');
        while (s > 0.05 && Math.ceil(Math.round(w0 * s) / 28) * Math.ceil(Math.round(h0 * s) / 28) > MAX_TOKENS) s *= 0.99;
        c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var d = c.toDataURL('image/jpeg', 0.9); res({ media_type: 'image/jpeg', data: d.slice(d.indexOf(',') + 1) });
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(fail('image_rejected')); };
      img.src = url;
    });
  }
  var reader = {
    limits: function () { return Promise.resolve(cfg() ? { images: true } : null); },
    json: function (prompt, opts) {
      var c = cfg(); opts = opts || {};
      if (!c) return Promise.reject(fail('not_granted'));
      var file = opts.images && opts.images[0];
      if (!file) return Promise.reject(fail('image_rejected'));
      var ctl = new AbortController(), timedOut = false, t = setTimeout(function () { timedOut = true; ctl.abort(); }, TIMEOUT_MS);
      if (opts.signal) { if (opts.signal.aborted) ctl.abort(); else opts.signal.addEventListener('abort', function () { ctl.abort(); }); }
      return toJpeg(file).then(function (image) {
        return fetch(c.url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'X-Keddie-Key': c.pass }, body: JSON.stringify({ prompt: String(prompt || ''), image: image }) });
      }).then(function (r) {
        return r.json().catch(function () { return { error: 'upstream' }; }).then(function (j) {
          if (j && j.error) { last = j.error + ' (' + r.status + ')'; throw fail(j.error); }
          if (!r.ok) { last = 'http ' + r.status; throw fail('upstream'); }
          last = 'ok ' + new Date().toTimeString().slice(0, 5); return j;
        });
      }, function (e) {
        if (e && e.code) throw e;
        if (ctl.signal.aborted && !timedOut) throw fail('cancelled');
        last = timedOut ? 'timeout' : 'offline'; throw fail(timedOut ? 'timeout' : 'offline');
      }).finally(function () { clearTimeout(t); });
    }
  };
  if (!(window.claude && window.claude.use)) {
    window.claude = window.claude || {};
    window.claude.use = function (name) { return Promise.resolve(name === 'sample' && cfg() ? reader : null); };
  }
  // Used by the diagnostics readout
  window.keddieScanStatus = function () { var c = cfg(); return 'scan=' + (c ? c.url.replace(/^https?:\/\//, '').split('/')[0] : 'off') + (last ? ' last=' + last : ''); };
  window.keddieScanSetup = function () {
    var c = cfg() || {};
    var url = window.prompt('Scorecard reading 1/2: paste the address of your scan server (https://…workers.dev). Leave empty to switch reading off.', c.url || '');
    if (url === null) return;
    url = url.trim();
    if (!url) { try { localStorage.removeItem(KEY); } catch (e) {} window.alert('Scorecard reading is off. Scans will use sample scores.'); return; }
    if (!/^https:\/\//.test(url)) { window.alert('The address must start with https://'); return; }
    var pass = window.prompt('Scorecard reading 2/2: type the passphrase you saved in Cloudflare.', '');
    if (pass === null || !pass.trim()) return;
    try { localStorage.setItem(KEY, JSON.stringify({ url: url, pass: pass.trim() })); } catch (e) {}
    if (window.keddieMapReload) setTimeout(window.keddieMapReload, 0); // same server serves the private map data
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Keddie-Key': pass.trim() }, body: '{}' })
      .then(function (r) { return r.json().then(function (j) { return [r.status, j]; }); })
      .then(function (a) { window.alert(a[0] === 401 ? 'The server answered, but the passphrase is wrong. Tap Scorecard setup again.' : a[0] === 503 ? 'The server answered, but its API key or passphrase isn\'t saved in Cloudflare yet.' : a[0] === 403 ? 'The server answered, but it doesn\'t accept this app\'s address. Check ALLOWED_ORIGINS.' : 'Connected. Scan a scorecard to try it.'); })
      .catch(function () { window.alert('Saved, but the server couldn\'t be reached. Check the address and your connection.'); });
  };
})();

// CACHE KEYS: Cache Storage only takes http(s) addresses. In the packed iPhone app the page is capacitor://localhost, so a
// relative key is refused ("Request url is not HTTP/HTTPS", David's phone 2026-12-27). There the keys get a made-up https
// address that is never requested. On the web they stay relative, so maps saved by older builds are still found.
window.keddieCacheKey = function (path) { return /^https?:$/.test(location.protocol) ? path : 'https://keddie.invalid' + path; };

// ==== MAP LOADER (2026-12-20, David: "Private link for map data") ================================================
// Licensed hole-map data is not in the public app. It comes from the scan server (same address and passphrase as
// scorecard reading, localStorage 'keddie.scan'): GET <server>/map -> { v, blocks: { name: text } }. About 1 MB for
// 18 holes, so it's kept in Cache Storage ('keddie-map'), not localStorage (iOS gives localStorage ~5 MB in all and
// rounds and photos live there). Used only when its v matches this build's DC_PRIVATE.v. Not set up or offline =
// the screens show their fallback ("Map not loaded").
(function () {
  var CACHE = 'keddie-map', REQ = window.keddieCacheKey('/__keddie-map.json'), state = 'off', mem = null;
  try { localStorage.removeItem('keddie.map'); } catch (e) {}
  function want() { return (window.DC_PRIVATE || {}).v || ''; }
  window.keddieMapBlocks = function () { return mem && mem.v === want() ? mem.blocks : null; };
  window.keddieMapStatus = function () { return 'map=' + (!want() ? 'none' : window.keddieMapBlocks() ? 'ok' : state); };
  function use(m) { mem = m; state = 'ok'; if (window.__dcPrivReset) window.__dcPrivReset(); }
  function fromCache() {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(CACHE).then(function (c) { return c.match(REQ); }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; });
  }
  function fetchNew() {
    var c; try { c = JSON.parse(localStorage.getItem('keddie.scan') || 'null'); } catch (e) { c = null; }
    if (!c || !c.url || !c.pass) { state = 'no-server'; return; }
    state = 'loading';
    fetch(new URL('/map', c.url).href, { headers: { 'X-Keddie-Key': c.pass }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
      .then(function (t) {
        var m = JSON.parse(t);
        if (!m || !m.blocks) throw new Error('empty');
        if (m.v !== want()) { state = 'stale(' + String(m.v).slice(0, 6) + ')'; return; }
        use(m);
        if (window.caches) caches.open(CACHE).then(function (k) { return k.put(REQ, new Response(t, { headers: { 'Content-Type': 'application/json' } })); }).catch(function () {});
      })
      .catch(function (e) { state = 'failed:' + (e && e.message || e); });
  }
  function load() {
    if (!want() || window.keddieMapBlocks()) return;
    fromCache().then(function (m) { if (m && m.blocks && m.v === want()) use(m); else fetchNew(); });
  }
  window.keddieMapReload = function () { mem = null; (window.caches ? caches.open(CACHE).then(function (c) { return c.delete(REQ); }) : Promise.resolve()).then(fetchNew, fetchNew); if (window.keddieHolesReload) window.keddieHolesReload(); };
  load();
  window.addEventListener('online', load);
})();

// ==== PRIVATE HOLE MAPS PER COURSE (2026-12-26, Hua Hin) =========================================================
// Same idea as the MAP LOADER, for whole courses: GET <server>/holes -> { v, files: { courseId: file } }, made by
// pack-hole-maps.py (never in the public build). Each course is saved on its own in Cache Storage 'keddie-map' (which
// sw.js keeps across builds), the list { v, ids } in localStorage 'keddie.holes'. At every start with a connection the
// phone asks for news; the saved maps stay whatever the server answers, so a round without signal always has them.
// For the screens: keddieHoleMapHas(id) -> true/false; keddieHoleMap(id) -> promise of the file or null, never
// rejects; window event 'keddie-holemaps' when the list has changed. If saving fails, the maps stay in memory until the
// app closes, and the readout says holes=ok(4)/not-saved:<why>.
(function () {
  var CACHE = 'keddie-map', LIST = 'keddie.holes', state = 'off', busy = null, mem = null;
  function key(id) { return window.keddieCacheKey('/__keddie-holes/' + encodeURIComponent(id) + '.json'); }
  function saved() { try { var l = JSON.parse(localStorage.getItem(LIST) || 'null'); return l && Array.isArray(l.ids) ? l : null; } catch (e) { return null; } }
  function list() { return mem ? { v: mem.v, ids: Object.keys(mem.files) } : saved(); }
  function told() { window.dispatchEvent(new Event('keddie-holemaps')); }
  window.keddieHoleMapHas = function (id) { var l = list(); return !!l && l.ids.indexOf(id) >= 0; };
  window.keddieHoleMap = function (id) {
    if (mem && mem.files[id]) return Promise.resolve(mem.files[id]);
    if (!window.caches || !window.keddieHoleMapHas(id)) return Promise.resolve(null);
    return caches.open(CACHE).then(function (c) { return c.match(key(id)); }).then(function (r) { return r ? r.json() : null; })
      .then(function (f) { if (f && Array.isArray(f.holes)) return f; throw new Error('missing'); })
      .catch(function () { try { localStorage.removeItem(LIST); } catch (e) {} state = 'lost'; told(); setTimeout(check, 0); return null; });  // iOS cleared it: ask the server again
  };
  window.keddieHolesStatus = function () { var l = list(); return 'holes=' + (l ? 'ok(' + l.ids.length + ')' + (state !== 'ok' && state !== 'off' ? '/' + state : '') : state); };
  function save(m) {
    var ids = Object.keys(m.files), old = saved();
    return caches.open(CACHE).then(function (c) {
      return Promise.all(ids.map(function (id) { return c.put(key(id), new Response(JSON.stringify(m.files[id]), { headers: { 'Content-Type': 'application/json' } })); })).then(function () {
        localStorage.setItem(LIST, JSON.stringify({ v: m.v, ids: ids }));   // last, so the list only names maps that are really saved
        return Promise.all((old ? old.ids : []).filter(function (id) { return ids.indexOf(id) < 0; }).map(function (id) { return c.delete(key(id)); }));
      });
    });
  }
  function check() {
    if (busy) return busy;
    var c; try { c = JSON.parse(localStorage.getItem('keddie.scan') || 'null'); } catch (e) { c = null; }
    if (!c || !c.url || !c.pass || !window.caches) { state = 'no-server'; return Promise.resolve(); }
    var l = saved(); state = 'loading';
    busy = fetch(new URL('/holes', c.url).href + (l ? '?v=' + encodeURIComponent(l.v) : ''), { headers: { 'X-Keddie-Key': c.pass }, cache: 'no-store' })
      .then(function (r) {
        if (r.status === 204) { mem = null; state = 'ok'; return; }
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json().then(function (m) {
          if (!m || !m.v || !m.files) throw new Error('empty');
          return save(m).then(function () { mem = null; state = 'ok'; told(); }, function (e) { mem = m; state = 'not-saved:' + (e && e.message || e); told(); });
        });
      })
      .catch(function (e) { state = 'failed:' + (e && e.message || e); })
      .then(function () { busy = null; });
    return busy;
  }
  window.keddieHolesReload = check;
  check();
  window.addEventListener('online', check);
})();

// ==== LOCATION AFTER A "NO" (W347, David's phone 2026-12-27, check 6a) ===========================================
// WebKit keeps a refused location for the lifetime of the page ("the permission state can not change again", Geolocation.cpp),
// so after switching it back on in iOS Settings the button did nothing until the app was restarted. Now, when Play asks
// after a refusal AND the app was left in between, the page reloads and asks again by itself, so the iOS question comes up.
// Only on Play without the Add a Past Round form (a reload would lose what is typed there); round mode still needs a restart.
// keddieAppSettings(): only in the native apps, opens keddie's page in iOS Settings (Capacitor hands 'app-settings:' to iOS).
// Back from there, Play asks again by itself. Whoever went to Settings without the button: the first tap asks again, only the next opens Settings.
(function () {
  var FLAG = 'keddie.locAgain', geo = navigator.geolocation, refused = false, left = false, sent = false, C = window.Capacitor;
  if (C && C.isNativePlatform && C.isNativePlatform()) window.keddieAppSettings = function () { if (refused && left && onPlay() && fresh()) return; sent = true; window.location.href = 'app-settings:'; };
  if (!geo || !geo.getCurrentPosition) return;
  var ask = geo.getCurrentPosition.bind(geo);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { if (refused) left = true; } else if (sent) { sent = false; if (refused && left && onPlay()) fresh(); } });
  function onPlay() { var A = window.DCApp; return !!A && A.activeName() === 'Play' && !document.querySelector('[data-add-screen]'); }
  function fresh() { try { sessionStorage.setItem(FLAG, '1'); } catch (e) { return false; } window.location.hash = 'Play'; window.location.reload(); return true; }
  geo.getCurrentPosition = function (ok, no, opts) {
    if (refused && left && onPlay() && fresh()) return;
    ask(ok, function (e) { if (e && e.code === 1) { refused = true; left = false; } if (no) no(e); }, opts);
  };
  var again = false; try { again = sessionStorage.getItem(FLAG) === '1'; sessionStorage.removeItem(FLAG); } catch (e) {}
  if (again) geo.getCurrentPosition(function (p) {
    try { localStorage.setItem('mycaddie.courseOrigin', JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude })); } catch (e) {}
    if (onPlay()) window.DCApp.refresh();
  }, function () {}, { timeout: 10000, maximumAge: 300000 });
})();

// ==== LOCATION WHILE LOCKED (David, 2026-12-30, W402) ================================================================
// iPhone app only (plugin KeddieTrack in native/): while a round is open keddie goes on locating with the phone locked, so the distances are right
// at once after unlocking, and the way the player took is kept on the phone (for the route on the round card, thread "Show the round's route on cards").
// Switch: settings.features.lockGps, missing = on. Round mode knows nothing about it: its watchPosition is answered by the plugin instead of WebKit.
//   - Starts with round mode's own location watch, so only in the foreground (iOS asks for that) and only on courses with hole maps.
//   - After unlocking: first the points walked meanwhile go into "walked" and the cart detection, then the newest position is handed over.
//   - Ends when the round is saved, signed or discarded. The plugin also ends it by itself: a drive, an hour without moving, 8 hours.
//   - A discarded round takes its points with it. The points go into the player's own account only (tracks.js), nobody else can read them; "Save as file" can carry them (window.keddieTracks()).
//   - If the plugin can't (no permission, error), WebKit answers as before.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieTrack') && C.Plugins && C.Plugins.KeddieTrack, geo = navigator.geolocation;
  if (!own || !geo || !geo.watchPosition) return;
  var realWatch = geo.watchPosition.bind(geo), realClear = geo.clearWatch.bind(geo), KEYS = ['mycaddie.data', 'mycaddie.nextRound', 'mycaddie.liveHole'];
  var watches = {}, nextId = 1e6, on = '', hole = 0, seen = 0, timer = 0, shownAt = 0, waited = [], err = '', copy = null, copying = false;
  window.keddieTrackStatus = function () { return 'track=' + (on ? 'on' : 'off') + (waited.length ? ' unlock=' + waited.slice(-5).join('/') + 'ms' : '') + (err ? '(' + err + ')' : ''); };
  window.keddieTracks = function () { return copy; };
  function get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function screen() { return window.DCApp ? window.DCApp.activeName() : ''; }
  function logic() { return screen() === 'RoundHole' ? window.DCApp.logic('RoundHole') : null; }
  function wanted() { var f = ((get('mycaddie.data') || {}).settings || {}).features || {}; return f.lockGps !== false && f.roundMode !== false; }
  // { id } of the open round ('' = none) and whether its round is stored
  function openRound() {
    var data = get('mycaddie.data') || {}, nr = get('mycaddie.nextRound'), t = nr && nr.course ? Date.parse(nr.at || '') : NaN, lh = get('mycaddie.liveHole') || {};
    if (isNaN(t) || Date.now() - t > 16 * 36e5) return '';
    var id = 'l' + t, rec = (data.rounds || []).find(function (r) { return r && r.id === id; });
    if (lh.id !== id || (rec && rec.complete) || (!rec && (lh.had || Date.now() - t > 2 * 36e5))) return '';
    if (rec && rec.pars && screen() !== 'RoundHole') return '';
    return id;
  }
  function stored(id) { return ((get('mycaddie.data') || {}).rounds || []).some(function (r) { return r && r.id === id; }); }
  function give(w, p) {
    if (!p || !watches[w.id]) return;
    seen = Math.max(seen, p.t); w.got = true;
    if (shownAt) { waited.push(Date.now() - shownAt); shownAt = 0; }
    w.ok({ timestamp: p.t, coords: { latitude: p.lat, longitude: p.lng, accuracy: p.acc, altitude: null, altitudeAccuracy: null, heading: null, speed: p.v >= 0 ? p.v : null } });
  }
  // What was walked or ridden while the screens slept
  function catchUp(list) {
    var L = logic(); if (!L) return;
    (list || []).forEach(function (p) {
      if (p.t <= seen) return; seen = p.t; var g = { lat: p.lat, lng: p.lng, acc: p.acc, t: p.t };
      if (g.acc > 35) return; try { L.rideAdd(g); L.walkAdd(g); } catch (e) { err = 'walked'; }
    });
  }
  function web(w, why) { if (why) err = String(why).slice(0, 40); if (watches[w.id] && w.real == null) w.real = realWatch(w.ok, w.no, w.opts); }
  function begin(w, id) {
    var L = logic(); hole = L ? L.state.hole : 0;
    own.start({ round: id, hole: hole }).then(function (a) {
      if (!a || !a.on) { on = ''; web(w, a && a.why); return; }
      on = id; err = ''; if (!watches[w.id]) return;   // already locked again: the points wait in the plugin
      if (id === openRound()) catchUp(a.missed);
      own.seen({}).catch(function () {});
      // older than 20 s: no signal lately, the next position comes by itself
      if (a.last && Date.now() - a.last.t < 20000) give(w, a.last);
    }, function (e) { on = ''; web(w, e && e.message || 'refused'); });
  }
  geo.watchPosition = function (ok, no, opts) {
    var id = screen() === 'RoundHole' && wanted() ? openRound() : '';
    if (!id) return realWatch(ok, no, opts);
    var w = { id: nextId++, ok: ok, no: no || function () {}, opts: opts, real: null }; watches[w.id] = w; begin(w, id); return w.id;
  };
  geo.clearWatch = function (n) { var w = watches[n]; if (!w) return realClear(n); delete watches[n]; if (w.real != null) realClear(w.real); };
  own.addListener('fix', function (p) { Object.keys(watches).forEach(function (k) { var w = watches[k]; if (w.real == null) give(w, p); }); });
  own.addListener('ended', function (e) { on = ''; err = e && e.why || 'ended'; Object.keys(watches).forEach(function (k) { web(watches[k]); }); });
  function check() {
    var id = openRound(), L = logic();
    if (on && (id !== on || !wanted())) {
      var was = on, gone = id !== was && !stored(was); on = '';
      own.stop({ why: gone ? 'discarded' : 'finished' }).then(function () { if (gone) return own.remove({ round: was }); }).catch(function () {});
      Object.keys(watches).forEach(function (k) { web(watches[k]); });
    }
    if (on && L && L.state.hole !== hole) { hole = L.state.hole; own.hole({ hole: hole }).catch(function () {}); }
    if (screen() === 'Settings') { if (!copying && !copy) { copying = true; own.read({}).then(function (a) { copy = a && a.tracks && Object.keys(a.tracks).length ? a.tracks : null; }).catch(function () {}).then(function () { copying = false; }); } } else copy = null;
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(check, ms); }
  ['setItem', 'removeItem'].forEach(function (m) {
    var real = Storage.prototype[m];
    Storage.prototype[m] = function (k) { var out = real.apply(this, arguments); if (this === window.localStorage && KEYS.indexOf(String(k)) >= 0) soon(200); return out; };
  });
  window.addEventListener('click', function () { soon(500); }, { capture: true, passive: true });
  // capture phase on window: runs before round mode starts its watch again
  window.addEventListener('visibilitychange', function () { shownAt = document.hidden ? 0 : Date.now(); }, true);
  // Screens reloaded, or keddie opened again after the round was closed elsewhere: end what is no longer wanted, and drop points without a round after 30 days
  function first() {
    own.state({}).then(function (a) {
      if (a && a.on) { on = a.round; check(); }
      var known = ((get('mycaddie.data') || {}).rounds || []).map(function (r) { return r && r.id; });
      (a && a.kept || []).forEach(function (id) { if (known.indexOf(id) < 0 && id !== openRound() && Date.now() - Number(id.slice(1)) > 30 * 864e5) own.remove({ round: id }).catch(function () {}); });
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(first, 1500); }); else setTimeout(first, 1500);
})();

// ==== PHOTOS TAKEN IN THE APP ALSO GO TO THE PHONE'S GALLERY (David, 2026-12-27, W381) ===============================
// iPhone app only (plugin KeddiePhotos in native/): a web page has no way to write to the gallery, and iOS doesn't keep a shot that is taken
// from a file button. Photos picked from the library are in there already and must not be doubled, so only camera shots are sent:
// WebKit names every one of them "image.jpg", while picked ones keep their own name (WKFileUploadPanel.mm, kUploadImageName).
// Round and profile photos only: a picture of a paper scorecard is just read and thrown away. The full-size shot goes to the gallery, not the
// small copy the round keeps. iOS asks for permission the first time; after a "Don't Allow" the photo still lands in the round.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddiePhotos') && C.Plugins && C.Plugins.KeddiePhotos;
  if (!own) return;
  var saved = 0, failed = 0, why = '', line = Promise.resolve();
  window.keddiePhotoStatus = function () { return 'gallery=' + saved + (failed ? ' no=' + failed + '(' + why + ')' : ''); };
  function base64(file) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = function () { no(r.error || new Error('unreadable')); };
      r.readAsDataURL(file);
    });
  }
  function keep(file) {
    // one after the other, so several shots never sit in memory together
    line = line.then(function () { return base64(file); }).then(function (data) { return own.save({ data: data }); })
      .then(function () { saved++; }).catch(function (e) { failed++; why = (e && (e.code || e.message)) || 'error'; });
  }
  // capture phase: the screens empty the input as soon as they have read it
  window.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || t.type !== 'file' || !/image/.test(t.accept || '') || /scorecard/i.test(t.getAttribute('aria-label') || '')) return;
    Array.prototype.slice.call(t.files || []).forEach(function (f) { if (t.hasAttribute('capture') || f.name === 'image.jpg') keep(f); });
  }, true);
})();

// ==== AERIAL PICTURES FROM APPLE MAPS (David, 2026-12-27, W385) =======================================================
// iPhone app only (plugin KeddieAerial in native/). In the web app, in "Keddie Live" without the plugin and on older installs window.keddieAerial
// doesn't exist, and the screens keep using the pictures they had.
//   window.keddieAerial({ key, s, w, n, e, px, keep }) -> Promise of { src, s, w, n, e }: src = blob address, s/w/n/e = the corners the picture REALLY
//     covers (degrees). Rejects with .code on any failure (no signal, 20 s without an answer), so the screens fall back.
//   keep 'round' = also stored on the phone for 12 hours at most, so a hole seen before works without signal. window.keddieAerialEnd() deletes them.
// Pictures are fetched one at a time, the newest wish first: the hole the player looks at now counts more than the ones fetched ahead.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieAerial') && C.Plugins && C.Plugins.KeddieAerial;
  if (!own) return;
  var MAX = 12 * 36e5, ROOM = 12, WAIT = 20000, have = new Map(), queue = [], working = false, era = 0, got = 0, failed = 0, why = '';
  window.keddieAerialStatus = function () { return 'apple=' + got + (failed ? ' no=' + failed + '(' + why + ')' : ''); };
  function free(x) { if (x && x.src) setTimeout(function () { URL.revokeObjectURL(x.src); }, 60000); }   // a screen may still be showing it
  function fail(code, text) { return Object.assign(new Error(text || code), { code: code }); }
  function toBlob(b64) { var t = atob(b64), a = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return new Blob([a], { type: 'image/jpeg' }); }
  function next() {
    if (working || !queue.length) return;
    working = true;
    var job = queue.pop(), timer = 0;
    Promise.race([own.picture(job.ask), new Promise(function (ok, no) { timer = setTimeout(function () { no(fail('slow', 'No answer')); }, WAIT); })]).then(function (r) {
      if (!r || !r.data) throw fail('failed', 'Nothing in the answer');
      if (job.era !== era) throw fail('ended', 'The round is over');
      got++; return { src: URL.createObjectURL(toBlob(r.data)), s: r.s, w: r.w, n: r.n, e: r.e, at: r.at || Date.now() };
    }).then(job.ok, function (e) { failed++; why = String((e && (e.code || e.message)) || 'error').slice(0, 40); job.no(e && e.code ? e : fail('failed', String(e && e.message || e))); })
      .then(function () { clearTimeout(timer); working = false; next(); });
  }
  window.keddieAerial = function (o) {
    var ask = { key: String(o.key || ''), s: +o.s, w: +o.w, n: +o.n, e: +o.e, px: Math.round(+o.px || 1024) }; if (o.keep === 'round') ask.keep = 'round';
    var id = [ask.key, ask.s, ask.w, ask.n, ask.e, ask.px].join('|'), old = have.get(id);
    if (old && old.made && Date.now() - old.made.at > MAX) { have.delete(id); free(old.made); old = null; }
    if (old && (old.keep || !ask.keep)) {
      have.delete(id); have.set(id, old);   // used last = kept longest
      var i = queue.indexOf(old.job); if (i >= 0) queue.push(queue.splice(i, 1)[0]);   // still waiting: to the front
      return old.promise;
    }
    var it = { keep: !!ask.keep, made: null };
    it.promise = new Promise(function (ok, no) { it.job = { ask: ask, era: era, ok: ok, no: no }; queue.push(it.job); }).then(function (r) { it.made = r; return r; }, function (e) { if (have.get(id) === it) have.delete(id); throw e; });
    if (old) free(old.made);
    have.set(id, it);
    have.forEach(function (x, k) { if (have.size > ROOM && x.made && x !== it) { have.delete(k); free(x.made); } });
    next(); return it.promise;
  };
  window.keddieAerialEnd = function () {
    era++; queue.splice(0).forEach(function (j) { j.no(fail('ended', 'The round is over')); });
    have.forEach(function (x) { free(x.made); }); have.clear();
    return Promise.resolve(own.end()).then(function () {}, function () {});
  };
})();

// ==== APPLE'S OWN GLASS BARS (David, 2026-12-28, W435) ================================================================
// iPhone app on iOS 26 or newer only (plugin KeddieBars in native/). Always on there since W403 (David, 2026-12-31: "keep liquid glass"); its switch is gone.
// On older phones and in the web app nothing here runs: the screens' own tab bar and switcher show, exactly as before.
// The screens stay the only source: this mirrors the open screen's [data-fold-dock] (place, words, icons, what is selected, folded or not) into
// native bars lying over the web view, and a native pick clicks the matching web button. The web bar is only made see-through (opacity) while the
// native one shows, so a point test still tells whether something lies over it. As soon as anything does (a sheet, question or screen sliding in),
// with the keyboard up, or on a screen without a tab bar, the native bars go and the web bar is back, underneath whatever opened.
(function () {
  var C = window.Capacitor, own = C && C.isPluginAvailable && C.isPluginAvailable('KeddieBars') && C.Plugins && C.Plugins.KeddieBars;
  if (!own) return;
  var root = document.documentElement, FLAG = 'data-native-bars', SCALE = 3;
  var on = false, shown = false, last = '', seq = 0, until = 0, frame = 0, watch = null, lastPaint = 0, model = null, why = 'off', picks = 0;
  var pics = new Map(), sources = new Map(), nextId = 1, atRest = new Map();   // pics: what a picture shows -> { id, data, sent }
  window.keddieBarsStatus = function () { return 'glass=' + (!on ? 'off' : shown ? 'on' : 'waiting(' + why + ')') + ' picks=' + picks; };
  var css = document.createElement('style');
  css.textContent = 'html[' + FLAG + '] [data-fold-dock],html[' + FLAG + '] nav[data-k-glass]{opacity:0!important}';

  function $(el, q) { return Array.prototype.slice.call(el.querySelectorAll(q)); }
  function r1(n) { return Math.round(n * 2) / 2; }

  // ---- Pictures: an item's icon, words, dot or photo as a list of things to draw, then drawn once on a canvas
  function rgbLight(c) { var m = (c || '').match(/[\d.]+/g); return !!m && (m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11) > 150; }
  function token(el, name) {   // a token's real colour: read back from an element, whatever way it is written
    var p = document.createElement('span'); p.style.cssText = 'display:none;color:var(' + name + ')'; el.appendChild(p);
    var c = getComputedStyle(p).color; p.remove(); return c;
  }
  function clear(c) { return !c || c === 'transparent' || /,\s*0\)$/.test(c); }
  function svgSource(svg, fg, ball, flag) {
    var copy = svg.cloneNode(true), a = [svg].concat($(svg, '*')), b = [copy].concat($(copy, '*'));
    a.forEach(function (n, i) {
      var cs = getComputedStyle(n), raw = n.getAttribute('style') || '', fill = cs.fill, stroke = cs.stroke;
      if (/--k-on-accent/.test(raw)) fill = flag || fill; else if (/--k-(accent|spark)\b/.test(raw)) fill = ball || fill;
      else { if (fill === fg.from) fill = fg.to; if (stroke === fg.from) stroke = fg.to; }
      b[i].removeAttribute('style'); b[i].setAttribute('fill', fill); b[i].setAttribute('stroke', stroke);
    });
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  }
  // look: { fg: { from, to }, ball, flag, weight }. Places are relative to the item's middle, so a picture stays the same while the bar changes width
  function drawing(item, look) {
    var box = item.getBoundingClientRect(), k = item.offsetWidth ? box.width / item.offsetWidth : 1, ops = [];
    if (!k || !box.width) return null;
    var mx = box.left + box.width / 2, my = box.top + box.height / 2;
    function put(op, r) { op.x = r1((r.left - mx) / k); op.y = r1((r.top - my) / k); op.w = r1(r.width / k); op.h = r1(r.height / k); ops.push(op); }
    function tint(c) { return c === look.fg.from ? look.fg.to : c; }
    (function walk(el, clip) {
      Array.prototype.forEach.call(el.childNodes, function (n) {
        if (n.nodeType === 3) {
          if (!n.data.trim()) return;
          var range = document.createRange(); range.selectNodeContents(n); var cs = getComputedStyle(el);
          put({ t: 'text', s: n.data.trim().replace(/\s+/g, ' '), font: (el === item && look.weight || cs.fontWeight) + ' ' + cs.fontSize + ' ' + cs.fontFamily, c: tint(cs.color), ls: cs.letterSpacing }, range.getBoundingClientRect());
          return;
        }
        if (n.nodeType !== 1) return;
        var s = getComputedStyle(n), r = n.getBoundingClientRect(); if (s.display === 'none' || !r.width) return;
        if (n.tagName.toLowerCase() === 'svg') { put({ t: 'pic', src: svgSource(n, look.fg, look.ball, look.flag) }, r); return; }
        if (n.tagName === 'IMG') { if (n.src) put({ t: 'pic', src: n.src, r: clip, cover: 1 }, r); return; }
        var rad = Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.width / k / 2), ring = /(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px/.exec(s.boxShadow), bw = parseFloat(s.borderTopWidth) || 0;
        if (!clear(s.backgroundColor) || ring || bw) put({ t: 'box', r: rad, bg: clear(s.backgroundColor) ? '' : s.backgroundColor, bw: bw, bc: s.borderTopColor, rw: ring ? +ring[2] : 0, rc: ring ? tint(ring[1]) : '' }, r);
        walk(n, s.overflow === 'hidden' ? rad : clip);
      });
    })(item, 0);
    return ops;
  }
  function source(src) {   // a loaded picture, or null while it loads
    var it = sources.get(src); if (it) return it.ok ? it.img : null;
    it = { img: new Image(), ok: false }; sources.set(src, it);
    it.img.onload = function () { it.ok = true; kick(); };
    it.img.src = src; return null;
  }
  function picture(ops, wide) {   // -> { id, data, sent, w } or null while something still loads
    if (!ops) return null;
    var key = JSON.stringify(ops), have = pics.get(key); if (have) return have;
    var imgs = ops.map(function (o) { return o.t === 'pic' ? source(o.src) : true; });
    if (imgs.indexOf(null) >= 0) return null;
    var hw = 1, hh = 1; ops.forEach(function (o) { var m = o.rw || 0; hw = Math.max(hw, m - o.x, o.x + o.w + m); hh = Math.max(hh, m - o.y, o.y + o.h + m); });
    var fit = Math.min(1, wide / (2 * hw)), cv = document.createElement('canvas'); cv.width = Math.ceil(2 * hw * fit * SCALE); cv.height = Math.ceil(2 * hh * fit * SCALE);
    var c = cv.getContext('2d'); c.translate(cv.width / 2, cv.height / 2); c.scale(SCALE * fit, SCALE * fit);
    function round(x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    ops.forEach(function (o, i) {
      if (o.t === 'text') {
        c.font = o.font; c.fillStyle = o.c; c.textBaseline = 'alphabetic'; c.textAlign = 'center'; if ('letterSpacing' in c) c.letterSpacing = o.ls === 'normal' ? '0px' : o.ls;
        var m = c.measureText(o.s), up = m.fontBoundingBoxAscent || o.h * 0.78, down = m.fontBoundingBoxDescent || o.h * 0.22;
        c.fillText(o.s, o.x + o.w / 2, o.y + (o.h - up - down) / 2 + up); return;
      }
      if (o.t === 'pic') {
        c.save(); if (o.r) { round(o.x, o.y, o.w, o.h, o.r); c.clip(); }
        if (o.cover) { var im = imgs[i], z = Math.max(o.w / im.naturalWidth, o.h / im.naturalHeight), w = im.naturalWidth * z, h = im.naturalHeight * z; c.beginPath(); c.rect(o.x, o.y, o.w, o.h); c.clip(); c.drawImage(im, o.x + (o.w - w) / 2, o.y + (o.h - h) / 2, w, h); }
        else c.drawImage(imgs[i], o.x, o.y, o.w, o.h);
        c.restore(); return;
      }
      if (o.rw) { c.strokeStyle = o.rc; c.lineWidth = o.rw; round(o.x - o.rw / 2, o.y - o.rw / 2, o.w + o.rw, o.h + o.rw, o.r + o.rw / 2); c.stroke(); }
      if (o.bg) { c.fillStyle = o.bg; round(o.x, o.y, o.w, o.h, o.r); c.fill(); }
      if (o.bw) { c.strokeStyle = o.bc; c.lineWidth = o.bw; round(o.x + o.bw / 2, o.y + o.bw / 2, o.w - o.bw, o.h - o.bw, o.r - o.bw / 2); c.stroke(); }
    });
    var made = { id: 'p' + nextId++, data: cv.toDataURL('image/png').split(',')[1], sent: false };
    if (pics.size > 120) pics.forEach(function (x, k) { if (pics.size > 80 && !x.live) pics.delete(k); });
    pics.set(key, made); return made;
  }

  // ---- The open screen's bars
  function parts() {
    var A = window.DCApp, name = A && A.activeName(), layer = name && A.layerOf(name); if (!layer) return null;
    var nav = layer.querySelector('nav[data-k-glass]'); if (!nav) return null;
    var dock = nav.closest('[data-fold-dock]') || nav, tabs = dock === nav ? null : dock.querySelector('[role="tablist"][data-k-glass]');
    return { layer: layer, dock: dock, nav: nav, tabs: tabs, fold: dock === nav ? null : dock.querySelector(':scope > button[data-fold]'), play: dock === nav ? null : dock.querySelector(':scope > a[data-fold]') };
  }
  function idOf(el) { return el.getAttribute('href') || el.getAttribute('aria-label') || el.textContent.trim(); }
  function nameOf(el) { var c = el.cloneNode(true); $(c, '[aria-hidden="true"]').forEach(function (n) { n.remove(); }); return el.getAttribute('aria-label') || c.textContent.trim(); }
  function isOn(el) { return el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-selected') === 'true'; }
  // Where a part is heading, not where its fold animation has got to
  function place(el, d) {
    var s = el.style, h = parseFloat(s.height), w = parseFloat(s.width), l = parseFloat(s.left), r = parseFloat(s.right), b = parseFloat(s.bottom) || 0;
    if (isNaN(w)) w = d.width - (l || 0) - (r || 0);
    return { x: r1(d.left + (isNaN(l) ? d.width - (r || 0) - w : l)), y: r1(d.top + d.height - b - h), w: r1(w), h: r1(h) };
  }
  // Pictures are only made of a bar standing still and unfolded. While it folds, the native bar keeps those: Apple's control puts a picture that
  // changes during the animation in the wrong place until the animation ends (David's recording, 28c). The folded bar shows the same words, 13px.
  function build(p) {
    var d = p.dock.getBoundingClientRect(), folded = !!p.fold && p.fold.style.opacity === '1', wait = false, used = [];
    var text = token(p.nav, '--k-text'), spark = token(p.nav, '--k-spark'), accent = token(p.nav, '--k-accent'), flag = token(p.nav, '--k-on-accent');
    function pic(el, look, wide) { var m = picture(drawing(el, look), wide); if (!m) { wait = true; return ''; } used.push(m); return m.id; }
    function bar(el, id, frame, visible) {
      var items = $(el, '[data-scrub]'), wide = (frame.w - 4) / Math.max(1, items.length) - 8, box = el.getBoundingClientRect();
      var still = !folded && Math.abs(box.width - frame.w) < 0.6 && Math.abs(box.height - frame.h) < 0.6;
      return { id: id, x: frame.x, y: frame.y, w: frame.w, h: frame.h, visible: visible, selected: items.findIndex(isOn), items: items.map(function (it) {
        var from = getComputedStyle(it).color, isNav = id === 'nav', side = function (sel) { return { fg: { from: from, to: sel ? spark : text }, ball: sel ? spark : accent, flag: sel ? '#FFFFFF' : flag, weight: isNav ? (sel ? '700' : '600') : '' }; };
        var key = [id, idOf(it), it.getAttribute('aria-label'), it.textContent, text, spark, $(it, 'img').map(function (n) { return n.src; })].join('|'), kept = atRest.get(key), sel = isOn(it);
        if (kept && (!still || kept.sel === sel && kept.wide === wide)) { used.push(kept.off, kept.on); return { id: idOf(it), label: nameOf(it), off: kept.off.id, on: kept.on.id }; }
        var made = { id: idOf(it), label: nameOf(it), off: pic(it, side(false), wide), on: pic(it, side(true), wide) };
        if (still && made.off && made.on) { if (atRest.size > 40) atRest.clear(); atRest.set(key, { sel: sel, wide: wide, off: used[used.length - 2], on: used[used.length - 1] }); }
        return made;
      }) };
    }
    function circle(el, id) { var f = place(el, d), c = getComputedStyle(el).color; return { id: id, label: el.getAttribute('aria-label') || '', x: f.x, y: f.y, w: f.w, h: f.h, visible: folded, pic: pic(el, { fg: { from: c, to: c } }, f.w) }; }
    var m = { dark: rgbLight(text), bars: [bar(p.nav, 'nav', p.dock === p.nav ? { x: r1(d.left), y: r1(d.top), w: r1(d.width), h: r1(d.height) } : place(p.nav.parentNode, d), !folded)], circles: [] };
    if (p.tabs) m.bars.push(bar(p.tabs, 'tabs', place(p.tabs.parentNode, d), true));
    if (p.fold) m.circles.push(circle(p.fold, 'fold')); if (p.play) m.circles.push(circle(p.play, 'play'));
    if (wait) return null;
    m.used = used; return m;
  }
  function blocked(p) {
    var st = document.getElementById('stage');
    if (document.body.classList.contains('turnup') || st.classList.contains('land')) return 'turned';
    if (st.classList.contains('kb')) return 'keyboard';
    var s = st.getBoundingClientRect(), l = p.layer.getBoundingClientRect(); if (Math.abs(l.left - s.left) > 1 || Math.abs(l.top - s.top) > 1) return 'moving';
    if ($(p.layer, '[aria-modal="true"]').some(function (m) { return m.getClientRects().length && getComputedStyle(m).visibility !== 'hidden'; })) return 'dialog';
    var d = p.dock.getBoundingClientRect(); if (!d.width || d.bottom > window.innerHeight + 1) return 'no bar';
    var pts = [[0.02, 0.5], [0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.98, 0.5]].map(function (q) { return [d.left + d.width * q[0], d.top + d.height * q[1]]; });
    if (p.tabs) { var t = p.tabs.getBoundingClientRect(); [0.06, 0.5, 0.94].forEach(function (q) { pts.push([t.left + t.width * q, t.top + t.height / 2]); }); }
    var inside = 0, over = pts.some(function (q) { var h = document.elementFromPoint(q[0], q[1]); if (h && p.dock.contains(h)) { inside++; return false; } return !(h && h.contains(p.dock)) && !under(h, p); });
    return over || !inside ? 'covered' : '';
  }
  // The gaps beside the folded row show the page itself, which is below the bar: only something ABOVE it counts as covering
  function under(h, p) {
    if (!h || !p.layer.contains(h)) return false;
    var top = p.dock; while (top.parentNode && !top.parentNode.contains(h)) top = top.parentNode;   // the branch with the bar, and the branch with the hit
    var other = h; while (other.parentNode && other.parentNode !== top.parentNode) other = other.parentNode;
    var a = +getComputedStyle(other).zIndex || 0, b = +getComputedStyle(top).zIndex || 0;
    return a < b || (a === b && !!(other.compareDocumentPosition(top) & 4));
  }

  // ---- Keeping up
  function hide(reason) {
    why = reason; model = null; if (!shown && !last) return;
    seq++; shown = false; last = ''; root.removeAttribute(FLAG);
    own.hide({}).catch(function () {});
  }
  function check() {
    var p = parts(); if (!p) return hide('no bar');
    var b = blocked(p); if (b) return hide(b);
    if (Date.now() - lastPaint > 60 || !model || model.dock !== p.dock) { lastPaint = Date.now(); var m = build(p); if (!m) return; model = m; m.dock = p.dock; }
    var plain = JSON.stringify({ dark: model.dark, bars: model.bars, circles: model.circles });
    if (plain === last) return;
    last = plain; var fresh = model.used.filter(function (x) { return !x.sent; }), images = {}, mine = ++seq;
    pics.forEach(function (x) { x.live = false; }); model.used.forEach(function (x) { x.live = true; });
    fresh.forEach(function (x) { images[x.id] = x.data; x.sent = true; });
    own.show({ state: plain, images: images }).then(function () { if (mine === seq && on) { shown = true; why = ''; root.setAttribute(FLAG, ''); } }, function (e) {
      fresh.forEach(function (x) { x.sent = false; }); if (mine === seq) hide(String(e && e.message || 'refused').slice(0, 40));
    });
  }
  function tick() { frame = 0; if (!on) return; check(); watch.takeRecords(); if (Date.now() < until) frame = requestAnimationFrame(tick); }
  function kick() { until = Date.now() + 700; if (on && !frame) frame = requestAnimationFrame(tick); }
  // takeRecords: our own reading (token) touches the page for a moment, which must not wake us again
  function changed() { if (on) { until = Date.now() + 700; check(); watch.takeRecords(); if (!frame) frame = requestAnimationFrame(tick); } }   // at once: the sheet and the change of bars land in the same picture
  function start() {
    if (on) return; on = true; document.head.appendChild(css);
    watch = new MutationObserver(changed); watch.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['style', 'class', 'aria-selected', 'aria-current', 'data-on-photo'] });
    window.addEventListener('resize', kick); kick();
  }
  own.addListener('pick', function (e) {
    var p = on && parts(); if (!p) return; picks++;
    var el = e.bar === 'fold' ? p.fold : e.bar === 'play' ? p.play : $(e.bar === 'nav' ? p.nav : p.tabs || p.nav, '[data-scrub]').filter(function (x) { return idOf(x) === e.id; })[0];
    if (el && (e.tap || !isOn(el))) el.click();
    last = last && ' ';   // whatever came of it, tell the native bar again what is really selected
    kick();
  });
  own.remove({}).catch(function () {});   // screens reloaded while it was showing
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

// ==== ANDROID BACK BUTTON (David, 2027-01-01: "the system back button on android phones always closes the web app"). Android only: on iPhones extra history
// entries would bring Safari's own swipe back. One history entry per step that back can take: open sheet or question, screen, tab other than Home. So on Home
// with nothing open the button closes the app, as in other apps. Chrome skips ALL entries of the page as soon as one was added without a tap of its own, so each tap adds
// one at most. Whatever is missing then, and round mode as a whole (back only closes things there or asks "Leave the round?"), is caught by a CloseWatcher: Chrome gives
// it the back button before the history, and one may always exist without a tap. Chrome before 126 has none: there round mode collects up to 4 spare entries (stop 50b, 2027-01-01).
(function () {
  if (!/Android/i.test(navigator.userAgent) || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) return;
  var App = window.DCApp, have = (history.state && history.state.kback) || 0, skip = 0, timer = 0, tap = false, watch = null;
  function stage() { return document.getElementById('stage'); }
  function seen(el) { if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return false; var r = el.getBoundingClientRect(), s = stage().getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > s.left + 1 && r.left < s.right - 1 && r.bottom > s.top + 1 && r.top < s.bottom - 1; }
  function all(root, sel) { return Array.prototype.filter.call(root.querySelectorAll(sel), seen); }
  function layer() { var n = App.activeName(); return n && App.layerOf(n); }
  // what lies over the screen: the account question (account.js), otherwise the sheets and questions of the top screen, topmost last
  function modals() { var own = stage() && all(stage(), '[data-account] [aria-modal="true"]'); if (own && own.length) return own; var l = layer(); return l ? all(l, '[aria-modal="true"]') : []; }
  function depth() {
    var s = App.stack(), n = s.length; if (!n) return 0;
    return n - 1 + (s[0] === 'SignIn' && n === 1 ? (find(layer(), /^Back( to .*)?$/).length ? 1 : 0) : s[0] !== 'Main' ? 1 : 0) + modals().length + (s[n - 1] === 'RoundHole' && !window.CloseWatcher ? 4 : 0);
  }
  function word(el) { return (el.getAttribute('aria-label') || el.textContent || '').trim(); }
  function find(root, re) { return all(root, 'button,a[href],[role="button"]').filter(function (b) { return re.test(word(b)) && !b.disabled; }); }
  // a sheet's or question's own way out: its Close, otherwise its Cancel. Looked for in the box itself, then around it (the dark area beside a sheet is its Close button)
  function out(m) { for (var r = m, i = 0; r && r !== stage() && i < 4; i++, r = r.parentElement) { var b = find(r, /^(Close\b.*|Cancel|Not now|Keep\b.*|Back)$/); if (b.length) return b[0]; if (r.hasAttribute('data-screen')) break; } return null; }
  function back() {
    var m = modals(), l = layer(), s = App.stack(), b; if (!l) return;
    if (m.length) { b = out(m[m.length - 1]); if (b) b.click(); return; }   // no way out of its own: it needs an answer, back does nothing
    if (s[s.length - 1] === 'RoundHole') { b = find(l, /^Close and save\b/)[0] || l.querySelector('[data-exit]'); if (b) b.click(); return; }
    b = find(l, /^(Back( to .*)?|Close\b.*)$/)[0]; if (b) { b.click(); return; }
    if (s.length > 1) App.go(s[s.length - 2]); else if (s[0] !== 'Main' && s[0] !== 'SignIn') App.go('Main');   // the first start and after Log out: nothing lies behind Sign in
  }
  // the watcher is there while a round is open or entries are missing, and gone on Home, where back closes the app
  function guard() {
    if (!window.CloseWatcher) return; var on = App.activeName() === 'RoundHole' || (!skip && depth() > have);
    if (on && !watch) { watch = new window.CloseWatcher(); watch.onclose = function () { watch = null; back(); guard(); soon(); }; }
    else if (!on && watch) { var w = watch; watch = null; w.onclose = null; w.destroy(); }
  }
  // as many entries as there are steps back
  function fit() {
    if (skip) return; var d = depth();
    if (have < d && tap) { tap = false; have++; history.pushState({ kback: have }, ''); }
    if (have > d) { skip = 1; var n = have - d; have = d; history.go(-n); setTimeout(function () { skip = 0; }, 400); }
    guard();
  }
  function soon() { clearTimeout(timer); setTimeout(fit, 80); timer = setTimeout(fit, 700); }   // the slide of a screen takes 0.3 s
  window.addEventListener('popstate', function () {
    if (skip) { skip = 0; soon(); return; }
    if (!have) return; have--; back(); soon();
  });
  window.addEventListener('click', function (e) { if (e.isTrusted) tap = true; soon(); }, true); window.addEventListener('load', soon);
  if (window.CloseWatcher) setInterval(guard, 1000);   // a round can open without a tap, and later than a tap's 0.7 s
})();
