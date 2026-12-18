// node scripts/make-icons.cjs <icon.svg>: renders the 1024px App Store icon (opaque, square; iOS rounds the
// corners itself) and a plain white launch image, both into the Xcode asset catalog.
// Needs Playwright + Chromium. Icon source: app-build/icon.svg (same SVG as the web app icons).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const assets = path.join(__dirname, '..', 'ios', 'App', 'App', 'Assets.xcassets');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const svg = fs.readFileSync(process.argv[2], 'utf8');
  const s = 1024;
  await p.setViewportSize({ width: s, height: s });
  const sized = svg.replace(/<svg([^>]*?)\swidth="\d+"\s+height="\d+"/, '<svg$1').replace('<svg', `<svg width="${s}" height="${s}"`);
  await p.setContent(`<html><body style="margin:0;background:#1C1714">${sized}</body></html>`);
  await p.screenshot({ path: path.join(assets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), omitBackground: false });
  // Launch image: plain white, so the native launch hands over to the web app's own white splash without a jump.
  await p.setViewportSize({ width: 2732, height: 2732 });
  await p.setContent('<html><body style="margin:0;background:#FFFFFF"></body></html>');
  for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'])
    await p.screenshot({ path: path.join(assets, 'Splash.imageset', f), type: 'png' });
  await b.close();
})();
