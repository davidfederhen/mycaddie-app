#!/usr/bin/env python3
"""Build the myCaddie phone app from the design canvas.

Usage: python3 build.py <canvas_project_dir> <assets_dir> <out_dir>
  canvas_project_dir: the canvas's project/ folder (*.dc.html + canvas.json), downloaded unchanged
  assets_dir:         canvas assets named by their id (e.g. e3bdf....json)
  out_dir:            the finished app (index.html, screens.js, ...) ready for GitHub Pages

The canvas files are NOT edited by hand: every app-only change is a rule below, so a rebuild after any canvas
change gives the same app. App-only rules:
  - screens fill the phone (390x844 board size -> 100%)
  - the simulated status bar is hidden by the shell's CSS (the phone shows its real one)
  - keyframe names used by several screens with different meanings get a per-screen suffix
  - canvas asset URLs (/_blob/<id>) point at the bundled copy (assets/<id>.<ext>)
"""
import json, os, re, shutil, sys, hashlib, datetime

SKIP = {'Workbench'}                      # design sandbox, not part of the app
TABS = ['Main', 'Stats', 'Play', 'Caddie', 'Profile']
SHEETS = ['Club', 'Course']               # pages of Play's course sheet (switch in place, Play shows behind); missing boards are skipped (Club merged into Course, 2026-12-12)
SLIDERS = ['Course']                      # full-screen boards that slide themselves in (2026-12-13): the real screen underneath shifts/dims; their dark root background becomes transparent
OVER = ['StartRound']                     # full screens that push over a slider instead of replacing it (design 22, 2026-12-21)
HERE = os.path.dirname(os.path.abspath(__file__))


def parse(path):
    s = open(path, encoding='utf-8').read()
    a, b = s.index('<x-dc>') + 6, s.rindex('</x-dc>')
    inner = s[a:b]
    helmet = ''
    m = re.search(r'<helmet>([\s\S]*?)</helmet>', inner)
    if m:
        helmet = m.group(1)
        inner = inner[:m.start()] + inner[m.end():]
    m = re.search(r'<script type="text/x-dc" data-dc-script([^>]*)>([\s\S]*?)</script>', s)
    js = m.group(2) if m else ''
    props = {}
    pm = re.search(r"data-props='([^']*)'", m.group(1)) if m else None
    if not pm and m:
        pm = re.search(r'data-props="([^"]*)"', m.group(1))
    if pm:
        raw = pm.group(1).replace('&quot;', '"').replace('&#39;', "'").replace('&amp;', '&')
        try:
            props = json.loads(raw)
        except Exception as e:
            print('  ! props not parsed in', path, e)
    css = '\n'.join(re.findall(r'<style[^>]*>([\s\S]*?)</style>', helmet))
    title = re.search(r'<title>([^<]*)</title>', s)
    return dict(template=inner, js=js, props=props, css=css, title=title.group(1) if title else '')


def main(src, assets, out):
    names = sorted(f[:-8] for f in os.listdir(src) if f.endswith('.dc.html') and f[:-8] not in SKIP)
    screens = {n: parse(os.path.join(src, n + '.dc.html')) for n in names}

    # keyframes defined differently by several screens -> make them per screen
    kf = {}
    for n, sc in screens.items():
        for m in re.finditer(r'@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}', sc['css']):
            kf.setdefault(m.group(1), {})[n] = re.sub(r'\s+', '', m.group(2))
    clash = [k for k, v in kf.items() if len(set(v.values())) > 1]
    for n, sc in screens.items():
        for k in clash:
            if n in kf[k]:
                pat = re.compile(r'(?<![\w-])' + re.escape(k) + r'(?![\w-])')
                for part in ('css', 'template', 'js'):
                    sc[part] = pat.sub(k + '__' + n, sc[part])
    if clash:
        print('  renamed per-screen keyframes:', ', '.join(clash))

    # Canvas bug fixes the app needs (also worth fixing on the canvas; harmless once fixed there):
    # swipe-back cancels "whatever started under the finger" with a synthetic pointercancel, which its own window
    # listener also catches, so a finger swipe-back always cancelled itself (trackpad swipes weren't affected)
    for n, sc in screens.items():
        sc['js'] = sc['js'].replace('if (ev.pointerId !== id) return; off(); if (!on) return;',
                                    'if (ev.pointerId !== id || !ev.isTrusted) return; off(); if (!on) return;')

    # fill the phone instead of the 390x844 board
    for n, sc in screens.items():
        t, c = re.subn(r'(<div data-ch-root=""[^>]*?style="[^"]*?)width: 390px; height: 844px;', r'\1width: 100%; height: 100%;', sc['template'], count=1)
        if not c:
            t, c = re.subn(r'width: 390px; height: 844px;', 'width: 100%; height: 100%;', sc['template'], count=1)
        if not c:
            print('  ! no 390x844 root found in', n)
        sc['template'] = t

    # sliders fake the previous screen with a dark root background; in the app the real screen shows through instead
    for n in SLIDERS:
        if n in screens:
            t, c = re.subn(r'(<div data-ch-root=""[^>]*?)background: #1D211E;', r'\1background: transparent;', screens[n]['template'], count=1)
            if not c: print('  ! slider root background not found in', n)
            screens[n]['template'] = t

    # Course's search page header has no data-ch-header (the canvas keys collapse logic on that); mark it for the runtime's HEADER RULE
    if 'Course' in screens:
        t, c = re.subn(r'(<div data-search-layer=""[^>]*>\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<div )(style="flex-shrink: 0; position: relative; z-index: \d+; height: (?:98px;|calc\(98px))', r'\1data-app-head="" \2', screens['Course']['template'], count=1)
        if not c: print('  ! Course search header not found')
        screens['Course']['template'] = t

    # board-size numbers in code (Home's full-screen viewer) -> the phone's real size
    for n, sc in screens.items():
        j = sc['js']
        j = j.replace("'translateX(390px) rotate(90deg)'", "DCTURN()")
        j = j.replace("'390px'", "(DCW() + 'px')").replace("'844px'", "(DCH() + 'px')")
        j = j.replace('844 : 390', 'DCH() : DCW()').replace('390 / 318', 'DCW() / 318')
        # sheet/page widths hardcoded to the 390 board (course sheet, Add round): use the phone's width, else pages stop short on wider phones
        j = re.sub(r'\bW = 390\b', 'W = DCW()', j).replace('el.clientWidth : 390', 'el.clientWidth : DCW()')
        j = j.replace('Math.min(812 / 318, 366 / 238)', 'Math.min((DCH() - 32) / 318, (DCW() - 24) / 238)')
        sc['js'] = j
        sc['template'] = sc['template'].replace('<svg width="390" ', '<svg width="100%" ')
        left = re.findall(r'.{30}\b(?:390|844)\b.{30}', j)
        if left:
            print('  ! board-size numbers left in', n, left[:3])

    # canvas assets
    os.makedirs(os.path.join(out, 'assets'), exist_ok=True)
    used = set()
    for n, sc in screens.items():
        for part in ('template', 'js', 'css'):
            for bid in re.findall(r'/_blob/([0-9a-f]{16,})', sc[part]):
                used.add(bid)
    blobmap = {}
    for bid in used:
        hit = [f for f in os.listdir(assets) if f.split('.')[0] == bid]
        if not hit:
            print('  ! asset missing locally:', bid)
            continue
        shutil.copy(os.path.join(assets, hit[0]), os.path.join(out, 'assets', hit[0]))
        blobmap[bid] = 'assets/' + hit[0]
    for n, sc in screens.items():
        for part in ('template', 'js', 'css'):
            sc[part] = re.sub(r'/_blob/([0-9a-f]{16,})', lambda m: blobmap.get(m.group(1), m.group(0)), sc[part])

    # PRIVATE MAP DATA (David, 2026-12-20: "Private link for map data"): licensed map data must never reach the public
    # repo. The canvas marks it; the build cuts it out (after every other rule, so the cut text is final) into a private
    # payload kept OUTSIDE out/, and leaves a token plus the canvas' fallback. dcapp.js puts the real text back from the
    # scan server (GET /map) before compiling the screen.
    private, fallbacks = {}, {}
    for n, sc in screens.items():
        for part, start, end, fb_re, token in (
            ('template', r'<!--\s*PRIVATE-MAP:([\w-]+) START\s*-->', '<!-- PRIVATE-MAP:{} END -->',
             r'\s*<!--\s*PRIVATE-MAP:{} FALLBACK\s*-->([\s\S]*?)<!--\s*/FALLBACK\s*-->', '<!--KPM:{}-->'),
            ('js', r'//\s*PRIVATE-MAP:([\w-]+) START[^\n]*\n', '// PRIVATE-MAP:{} END',
             r'\s*//\s*PRIVATE-MAP:{} FALLBACK[^\n]*\n([\s\S]*?)//\s*/FALLBACK[^\n]*', '/*KPM:{}*/')):
            s = sc[part]
            while True:
                m = re.search(start, s)
                if not m:
                    break
                name = m.group(1)
                em = re.search(re.escape(end.format(name)).replace(r'\ ', r'\s*'), s[m.end():])
                if not em:
                    sys.exit('  ! PRIVATE-MAP:%s START without END in %s (%s)' % (name, n, part))
                if name in private:
                    sys.exit('  ! PRIVATE-MAP:%s used twice' % name)
                private[name] = s[m.end():m.end() + em.start()]
                rest = s[m.end() + em.end():]
                fm = re.match(fb_re.format(re.escape(name)), rest)
                fallbacks[name] = fm.group(1) if fm else ''
                if fm:
                    rest = rest[fm.end():]
                s = s[:m.start()] + token.format(name) + rest
            sc[part] = s
        if re.search(r'PRIVATE-MAP', sc['template'] + sc['js']):
            sys.exit('  ! stray PRIVATE-MAP marker left in ' + n)
    priv_ver = hashlib.sha256(json.dumps(private, sort_keys=True).encode()).hexdigest()[:12] if private else ''
    priv_path = os.path.join(os.path.dirname(os.path.abspath(out)), os.path.basename(os.path.abspath(out)) + '-private-map.json')
    if private:
        json.dump({'v': priv_ver, 'blocks': private}, open(priv_path, 'w', encoding='utf-8'), ensure_ascii=False)
        print('  private map blocks %s -> %s (v %s; upload to the scan server, never to the repo)' % (', '.join(sorted(private)), priv_path, priv_ver))

    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    data = {n: {k: sc[k] for k in ('template', 'js', 'props', 'css', 'title')} for n, sc in screens.items()}
    cfg = {'tabs': [t for t in TABS if t in screens], 'sheets': [t for t in SHEETS if t in screens], 'sliders': [t for t in SLIDERS if t in screens], 'over': [t for t in OVER if t in screens], 'start': 'Main', 'built': stamp}
    body = ('window.DC_APP=' + json.dumps(cfg) + ';\nwindow.DC_SCREENS=' + json.dumps(data, ensure_ascii=False) + ';\n' +
            'window.DC_PRIVATE=' + json.dumps({'v': priv_ver, 'fallbacks': fallbacks}, ensure_ascii=False) + ';\n')
    body = re.sub(r'https://fonts\.googleapis\.com/css2\?[^\'"\\ ]+', 'fonts.css', body)   # fonts come from our own files, never from Google (src/fonts.css): Google would learn every player's IP address
    if 'fonts.g' in body: sys.exit('  ! a screen still loads a font from Google')
    open(os.path.join(out, 'screens.js'), 'w', encoding='utf-8').write(body)

    # shell files
    for f in os.listdir(os.path.join(HERE, 'src')):
        p = os.path.join(HERE, 'src', f)
        if os.path.isfile(p):
            shutil.copy(p, os.path.join(out, f))
    # cache version for the service worker = hash of everything shipped
    h = hashlib.sha256()
    for root, _, files in sorted(os.walk(out)):
        for f in sorted(files):
            if f != 'sw.js':
                h.update(open(os.path.join(root, f), 'rb').read())
    ver = h.hexdigest()[:12]
    sw = os.path.join(out, 'sw.js')
    if os.path.exists(sw):
        t = open(sw).read()
        pics = sorted(v for v in blobmap.values() if v.endswith(('.webp', '.png', '.jpg', '.svg')))   # small canvas pictures must be there offline too
        # data files a round needs without signal: everything except the Home map packs (clubmaps, 11 MB, Home has a fallback)
        adir = os.path.join(out, 'assets')
        data_files = sorted('assets/' + f for f in os.listdir(adir) if f.endswith('.json') and '"mycaddie.clubmaps/' not in open(os.path.join(adir, f), encoding='utf-8').read(80))
        print('  stored on the phone at install:', ', '.join(data_files))
        t = t.replace('__DATA__', json.dumps(data_files))
        open(sw, 'w').write(t.replace("concat(__IMAGES__)", 'concat(' + json.dumps(pics) + ')').replace('__VERSION__', ver))
    idx = os.path.join(out, 'index.html')
    t = open(idx).read(); open(idx, 'w').write(t.replace('__BUILT__', stamp).replace('__VERSION__', ver))
    leak_check(private, out)
    print('built %d screens -> %s (version %s)' % (len(screens), out, ver))


NUM = re.compile(r'-?\d+(?:\.\d+)?')


def grams(text, n=4):
    """Runs of n consecutive numbers that hold at least one decimal: coordinate lists and paths are distinctive."""
    xs = NUM.findall(text)
    return {','.join(xs[i:i + n]) for i in range(len(xs) - n + 1) if any('.' in x for x in xs[i:i + n])}


def hole_map_canaries():
    """Number runs of the private hole maps per course (data/private/hole-maps/, 2026-12-26), read fresh at every build and NOT written
    to private-canaries.txt: that file is public, and a hash of a short run with a real coordinate could be guessed back.
    Runs that the public OpenStreetMap maps hold too (same renderer: line widths, colours) say nothing and are left out."""
    data = os.path.join(HERE, '..', 'data')
    read = lambda d: [open(os.path.join(d, f), encoding='utf-8').read() for f in sorted(os.listdir(d)) if f.endswith('.json')] if os.path.isdir(d) else []
    mine = set().union(*[grams(t) for k in ('hole-maps', 'course-maps') for t in read(os.path.join(data, 'private', k))])
    if not mine:
        print('  ! private hole maps per course not found, so they are NOT part of this leak check')
    mine -= set().union(*[grams(t) for t in read(os.path.join(data, 'app', 'hole-maps'))])
    return {hashlib.sha256(g.encode()).hexdigest()[:16] for g in mine}


def leak_check(private, out):
    """Fail the build if private map data shows up in out/. It is remembered only as hashes of number runs
    (private-canaries.txt, safe to publish), so a later canvas that loses its markers still fails."""
    path = os.path.join(HERE, 'private-canaries.txt')
    known = set(open(path).read().split()) if os.path.exists(path) else set()
    known |= {hashlib.sha256(g.encode()).hexdigest()[:16] for b in private.values() for g in grams(b)}
    if not known:
        return
    open(path, 'w').write('\n'.join(sorted(known)) + '\n')
    known |= hole_map_canaries()
    hits = []
    for root, _, files in os.walk(out):
        for f in files:
            if not f.endswith(('.js', '.html', '.json', '.css', '.webmanifest')):
                continue
            p = os.path.join(root, f)
            text = open(p, encoding='utf-8', errors='ignore').read()
            n = sum(1 for g in grams(text) if hashlib.sha256(g.encode()).hexdigest()[:16] in known)
            # OpenStreetMap hole maps (gen_osm.py) are drawn by the same renderer as the private ones, so a few runs of line widths and colour digits
            # match by chance (13 to 15 of 56,000+ per file, 2026-12-22). One leaked hole would match in the hundreds. Every other file: no match at all
            osm = text.startswith('{"schema":"mycaddie.holemaps/1"') and '"ODbL 1.0"' in text[:400]
            if n > (30 if osm else 0):
                hits.append(os.path.relpath(p, out))
    if hits:
        open(os.path.join(out, 'screens.js'), 'w').write('/* build failed: private map data leak */\n')
        sys.exit('  ! BUILD FAILED: private map data found in out/ ' + ', '.join(hits))
    print('  leak check ok (%d private number runs known)' % len(known))


if __name__ == '__main__':
    main(*sys.argv[1:4])
