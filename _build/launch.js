// Renders iPhone launch pictures (apple-touch-startup-image): white with the app icon at 96pt and, 16pt below it, the
// lowercase "keddie" wordmark (Inter 700, 40pt, tracking -1.77, espresso), the pair centred as one block (David, design 12,
// 2026-12-18). Same as #splash in index.html, so the hand-over from iOS's launch picture to our splash is seamless
// (David, 2026-12-16). Also writes src/wordmark.png (3x), which #splash shows, so the splash never waits for the web font.
// Usage: NODE_PATH=$(npm root -g) node launch.js <out dir>   -> launch-<w>x<h>@<dpr>.png + prints the <link> tags
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
// [width, height, dpr, status bar height]: the app starts below the status bar (status-bar-style default), so #splash is
// centred in the area under it; the picture shifts the icon down by half the status bar to match.
const SIZES = [[440,956,3,62],[420,912,3,62],[402,874,3,62],[430,932,3,59],[393,852,3,59],[428,926,3,47],[390,844,3,47],[375,812,3,44],[414,896,3,44],[414,896,2,48],[375,667,2,20]];
(async () => {
  const out = process.argv[2] || 'src'; const icon = fs.readFileSync(path.join(__dirname, 'src', 'icon-192.png')).toString('base64');
  const b = await chromium.launch(); const tags = [];
  // Wordmark picture for #splash: rendered with the installed Inter, trimmed to the text box
  const WM = `<span id="wm" style="display:inline-block;font:700 40px/1 Inter,sans-serif;letter-spacing:-1.77px;color:#1C1714;padding:0 2px">keddie</span>`;
  { const p = await b.newPage({ deviceScaleFactor: 3 }); await p.setContent(`<html><body style="margin:0;background:transparent">${WM}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.locator('#wm').screenshot({ path: path.join(out, 'wordmark.png'), omitBackground: true }); await p.close(); }
  const wm = fs.readFileSync(path.join(out, 'wordmark.png')).toString('base64');
  const WMH = await (async () => { const p = await b.newPage(); await p.setContent(WM); const h = await p.locator('#wm').evaluate(e => e.getBoundingClientRect().height); await p.close(); return Math.round(h); })();
  for (const [w, h, d, sb] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d });
    await p.setContent(`<html><body style="margin:0;background:#FFFFFF;height:100vh;box-sizing:border-box;padding-top:${sb}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px"><img src="data:image/png;base64,${icon}" width="96" height="96" style="border-radius:22px"><img src="data:image/png;base64,${wm}" style="height:${WMH}px"></body></html>`);
    const f = `launch-${w}x${h}-${d}x.png`; await p.screenshot({ path: path.join(out, f) }); await p.close();
    tags.push(`<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="${f}">`);
  }
  await b.close(); console.log(tags.join('\n'));
})();
