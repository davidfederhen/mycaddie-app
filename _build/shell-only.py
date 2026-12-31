"""Builds the app again without the canvas, when only shell files in src/ changed. Usage: python3 _build/shell-only.py <out dir>
Takes the screens and data from the repo root as they are. The next normal build (build.py) replaces all of it."""
import datetime, hashlib, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
out = sys.argv[1]
shutil.copytree(ROOT, out, ignore=lambda d, names: [n for n in names if d == ROOT and (n.startswith('.') or n in ('_build', 'native', 'README.md'))], dirs_exist_ok=True)
old = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
for f in os.listdir(os.path.join(HERE, 'src')):
    shutil.copy(os.path.join(HERE, 'src', f), os.path.join(out, f))
p = os.path.join(out, 'screens.js')   # fonts from our own files, as in build.py
t = open(p, encoding='utf-8').read()
open(p, 'w', encoding='utf-8').write(re.sub(r'https://fonts\.googleapis\.com/css2\?[^\'"\\ ]+', 'fonts.css', t))
h = hashlib.sha256()   # same rule as build.py: everything shipped except sw.js
for folder, _, files in sorted(os.walk(out)):
    for f in sorted(files):
        if f != 'sw.js':
            h.update(open(os.path.join(folder, f), 'rb').read())
ver = h.hexdigest()[:12]
p = os.path.join(out, 'sw.js')
t = open(p, encoding='utf-8').read()
t = t.replace('concat(__IMAGES__)', re.search(r'concat\(\[.*?\]\)', old).group(0)).replace('__DATA__', re.search(r'const DATA = (\[.*?\])', old).group(1)).replace('__VERSION__', ver)
open(p, 'w', encoding='utf-8').write(t)
p = os.path.join(out, 'index.html')
t = open(p, encoding='utf-8').read()
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
open(p, 'w', encoding='utf-8').write(t.replace('__BUILT__', stamp).replace('__VERSION__', ver))
print('built the shell ->', out, 'version', ver)
