// Turns THIS checkout into "Keddie Live": the same native shell, but it loads the screens from the live
// GitHub Pages address instead of a packed copy, so every web ship appears on the phone without a reinstall.
// Use it in a SEPARATE clone (e.g. ~/keddie-live), never in the one that builds the normal Keddie app:
// it changes the Bundle ID and the Home Screen name in this checkout's Xcode project (local edits, never commit them).
//   npm ci && npm run live
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIVE_URL = 'https://davidfederhen.github.io/mycaddie-app/';
const BUNDLE_ID = process.env.KEDDIE_LIVE_ID || 'app.keddie.live';
const NAME = 'Keddie Live';

const here = dirname(fileURLToPath(import.meta.url));
const native = join(here, '..');
const run = (cmd) => execSync(cmd, { cwd: native, stdio: 'inherit' });

// 1. Normal sync: the packed files stay in as a fallback (Capacitor needs a local index.html to start).
run('node scripts/copy-web.mjs');
writeFileSync(join(native, 'www', 'live-offline.html'), `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Keddie Live</title>
<style>body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;
font:17px -apple-system,system-ui,sans-serif;color:#1d2a22;background:#fff;text-align:center;padding:0 32px}
p{color:#5b6660;margin:8px 0 24px}a{background:#1d4d33;color:#fff;border-radius:12px;padding:14px 28px;text-decoration:none}</style>
</head><body><strong>No connection</strong><p>Keddie Live loads the app from the internet.<br>Use the normal Keddie app offline.</p>
<a href="${LIVE_URL}">Try again</a></body></html>\n`);
run('npx cap sync ios');

// 2. Point the app at the live address (the copy of the config inside the Xcode project, written by cap sync).
const cfgPath = join(native, 'ios', 'App', 'App', 'capacitor.config.json');
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
cfg.server = { ...(cfg.server || {}), url: LIVE_URL, errorPath: 'live-offline.html' };
writeFileSync(cfgPath, JSON.stringify(cfg, null, '\t') + '\n');

// 3. Own Bundle ID and Home Screen name, so it sits next to the normal Keddie app. The lock screen card (target KeddieCard) needs its own ID below it.
const pbxPath = join(native, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const pbx = readFileSync(pbxPath, 'utf8').replace(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g, (_, id) => `PRODUCT_BUNDLE_IDENTIFIER = ${BUNDLE_ID}${id.endsWith('.card') ? '.card' : ''};`)
  .replace(/\t*CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;\n/g, '');   // Apple gives Sign in with Apple to paid memberships only, Keddie Live is a free install
writeFileSync(pbxPath, pbx);
const plistPath = join(native, 'ios', 'App', 'App', 'Info.plist');
const plist = readFileSync(plistPath, 'utf8').replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${NAME}$2`);
writeFileSync(plistPath, plist);

console.log(`\nKeddie Live ready: loads ${LIVE_URL}\nBundle ID ${BUNDLE_ID}, Home Screen name "${NAME}".`);
console.log('Next: open ios/App/App.xcodeproj, pick your Personal Team under Signing & Capabilities, choose the iPhone, press Run.');
