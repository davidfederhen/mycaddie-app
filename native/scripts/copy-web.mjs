// Copies the generated web app (repo root, what GitHub Pages serves) into native/www,
// which Capacitor packages inside the iPhone app. The canvas -> build.py -> repo root
// pipeline stays the single source; this shell never edits the app itself.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, '..', 'www');
// Not part of the app: repo plumbing, build sources, PWA-only launch pictures.
const skip = (name) =>
  name.startsWith('.') || ['native', '_build', 'README.md', '404.html', 'node_modules'].includes(name) ||
  /^launch-\d+x\d+-\dx\.png$/.test(name);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let n = 0;
for (const name of readdirSync(root)) {
  if (skip(name)) continue;
  cpSync(join(root, name), join(out, name), { recursive: true });
  n++;
}
console.log(`copied ${n} entries into native/www`);
