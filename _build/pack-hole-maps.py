#!/usr/bin/env python3
"""Pack the private hole maps into the one file David pastes into Cloudflare (KV namespace MAPS, key "holes").

Usage: python3 pack-hole-maps.py [<folder with *.app-v1.json>] [<output file>]
Output: { "v": <version>, "files": { courseId: file } }. "v" has to come first, the scan server reads it from the start of the text.
PRIVATE: the output never goes into the repo.
"""
import glob, hashlib, json, os, sys

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'private')
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DATA, 'hole-maps')
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(DATA, 'hole-maps-for-cloudflare.json')
files = {}
for p in sorted(glob.glob(os.path.join(src, '*.app-v1.json'))):
    d = json.load(open(p, encoding='utf-8'))
    if d.get('schema') != 'mycaddie.holemaps/1' or len(d.get('holes') or []) not in (9, 18):
        sys.exit('  ! not a hole map file: ' + p)
    if d['courseId'] in files:
        sys.exit('  ! two files for ' + d['courseId'])
    files[d['courseId']] = d
if not files:
    sys.exit('  ! no hole maps in ' + src)
v = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()[:12]
text = json.dumps({'v': v, 'files': files}, ensure_ascii=False, separators=(',', ':'))
open(out, 'w', encoding='utf-8').write(text)
print('%s: %d courses, %d holes, %d KB (v %s)' % (out, len(files), sum(len(f['holes']) for f in files.values()), len(text.encode()) // 1024, v))
