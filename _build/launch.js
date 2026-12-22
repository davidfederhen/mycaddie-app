// Renders iPhone launch pictures (apple-touch-startup-image): pink with the white K logo (104pt box) and, 16pt below it, the
// lowercase "keddie" wordmark (Inter 700, 40pt, tracking -1.77, white), the pair centred as one block (David, 2026-12-22, W248; before:
// white with the app icon). Same as #splash in index.html, so the hand-over from iOS's launch picture to our splash is seamless.
// Also writes src/wordmark.png (3x), which #splash shows, so the splash never waits for the web font. With a second argument it also
// writes the native app's launch picture (2732 x 2732, shown "aspect fill", so sized for a 956pt high phone).
// Usage: NODE_PATH=$(npm root -g) node launch.js <out dir> [native splash.png]   -> launch-<w>x<h>@<dpr>.png + prints the <link> tags
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
// [width, height, dpr, status bar height]: the app starts below the status bar (status-bar-style default), so #splash is
// centred in the area under it; the picture shifts the icon down by half the status bar to match.
const SIZES = [[440,956,3,62],[420,912,3,62],[402,874,3,62],[430,932,3,59],[393,852,3,59],[428,926,3,47],[390,844,3,47],[375,812,3,44],[414,896,3,44],[414,896,2,48],[375,667,2,20]];
(async () => {
  const out = process.argv[2] || 'src'; const LOGO = w => `<svg width="${w}" height="${w}" viewBox="0 0 120 120" fill="#FFFFFF" aria-hidden="true"><path d="M30 4H43L96 25L43 46V86Q43 88 41 88H30Q28 88 28 86V6Q28 4 30 4Z"/><path d="M47 46L62 46L92 92L76 92Z"/><rect x="18" y="102" width="84" height="7" rx="3.5"/></svg>`;
  const b = await chromium.launch(); const tags = [];
  // Wordmark picture for #splash: rendered with the installed Inter, trimmed to the text box
  const WM = `<span id="wm" style="display:inline-block;font:700 40px/1 Inter,sans-serif;letter-spacing:-1.77px;color:#FFFFFF;padding:0 2px">keddie</span>`;
  { const p = await b.newPage({ deviceScaleFactor: 3 }); await p.setContent(`<html><body style="margin:0;background:transparent">${WM}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.locator('#wm').screenshot({ path: path.join(out, 'wordmark.png'), omitBackground: true }); await p.close(); }
  const wm = fs.readFileSync(path.join(out, 'wordmark.png')).toString('base64');
  const WMH = await (async () => { const p = await b.newPage(); await p.setContent(WM); const h = await p.locator('#wm').evaluate(e => e.getBoundingClientRect().height); await p.close(); return Math.round(h); })();
  for (const [w, h, d, sb] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d });
    await p.setContent(`<html><body style="margin:0;background:#F0457A;height:100vh;box-sizing:border-box;padding-top:${sb}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px">${LOGO(104)}<img src="data:image/png;base64,${wm}" style="height:${WMH}px"></body></html>`);
    const f = `launch-${w}x${h}-${d}x.png`; await p.screenshot({ path: path.join(out, f) }); await p.close();
    tags.push(`<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="${f}">`);
  }
  if (process.argv[3]) {
    const k = 2732 / 956 / 2, p = await b.newPage({ viewport: { width: 1366, height: 1366 }, deviceScaleFactor: 2 });
    await p.setContent(`<html><body style="margin:0;background:#F0457A;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${16 * k}px">${LOGO(104 * k)}<div style="zoom:${k}">${WM}</div></body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: process.argv[3] }); await p.close();
  }
  await b.close(); console.log(tags.join('\n'));
})();
