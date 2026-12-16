// Renders iPhone launch pictures (apple-touch-startup-image): white with the app icon at 96pt, the same as #splash in
// index.html, so the hand-over from iOS's launch picture to our splash is seamless (David, 2026-12-16).
// Usage: NODE_PATH=$(npm root -g) node launch.js <out dir>   -> launch-<w>x<h>@<dpr>.png + prints the <link> tags
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
// [width, height, dpr, status bar height]: the app starts below the status bar (status-bar-style default), so #splash is
// centred in the area under it; the picture shifts the icon down by half the status bar to match.
const SIZES = [[440,956,3,62],[420,912,3,62],[402,874,3,62],[430,932,3,59],[393,852,3,59],[428,926,3,47],[390,844,3,47],[375,812,3,44],[414,896,3,44],[414,896,2,48],[375,667,2,20]];
(async () => {
  const out = process.argv[2] || 'src'; const icon = fs.readFileSync(path.join(__dirname, 'src', 'icon-192.png')).toString('base64');
  const b = await chromium.launch(); const tags = [];
  for (const [w, h, d, sb] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d });
    await p.setContent(`<html><body style="margin:0;background:#FFFFFF;height:100vh;box-sizing:border-box;padding-top:${sb}px;display:flex;align-items:center;justify-content:center"><img src="data:image/png;base64,${icon}" width="96" height="96" style="border-radius:22px"></body></html>`);
    const f = `launch-${w}x${h}-${d}x.png`; await p.screenshot({ path: path.join(out, f) }); await p.close();
    tags.push(`<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="${f}">`);
  }
  await b.close(); console.log(tags.join('\n'));
})();
