// Puts everything keddie.app and app.keddie.app serve into public/ (not in the repo). wrangler runs it before every deploy (wrangler.jsonc, "build").
//   public/app   the web app: the repo root, as GitHub Pages serves it
//   public/site  the pages of keddie.app from site/
// The privacy policy stays off the site, with every link to it, as long as something in it is still missing ("[...]"). DRAFT=1 shows it all the same, for looking at it.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = process.env.APP || join(here, '..', '..'), out = process.env.OUT || join(here, 'public');
if (!existsSync(join(root, 'screens.js'))) throw new Error('the web app is missing in ' + root);
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'app'), { recursive: true });
for (const f of readdirSync(root)) if (!f.startsWith('.') && !['_build', 'native', 'README.md', 'node_modules'].includes(f)) cpSync(join(root, f), join(out, 'app', f), { recursive: true });
cpSync(join(here, 'site'), join(out, 'site'), { recursive: true });
for (const f of readdirSync(join(here, '..', 'src'))) if (/^font-(inter|archivo)-[a-z-]+\.woff2$|^fonts(-license\.txt|\.css)$/.test(f)) cpSync(join(here, '..', 'src', f), join(out, 'site', f));

const page = join(out, 'site', 'privacy.html'), ready = !readFileSync(page, 'utf8').includes('['), show = ready || process.env.DRAFT === '1';
if (!show) rmSync(page);
for (const f of ['index.html', 'privacy.html']) { const p = join(out, 'site', f); if (existsSync(p)) writeFileSync(p, readFileSync(p, 'utf8').replace(/<!--POLICY-->([\s\S]*?)<!--\/POLICY-->/g, show ? '$1' : '')); }
console.log('keddie.app: web app and pages are in public/, privacy policy ' + (ready ? 'complete' : show ? 'as a draft' : 'left out, something is still missing in it'));
