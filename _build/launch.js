// Renders iPhone launch pictures (apple-touch-startup-image): espresso with the big K, the pink flag and the wordmark (David, 2026-12-27, W373; before:
// pink with a small white logo). The drawing is taken from #splash in src/index.html, so there is one source and the hand-over from iOS's
// launch picture to our splash is seamless. It is scaled by the screen height and centred sideways, also in the native picture.
// With a second argument it also writes the native app's launch picture (2732 x 2732, shown "aspect fill": the sides are cropped).
// Usage: NODE_PATH=$(npm root -g) node launch.js <out dir> [native splash.png]   -> launch-<w>x<h>-<dpr>x.png + prints the <link> tags
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const SIZES = [[440,956,3],[420,912,3],[402,874,3],[430,932,3],[393,852,3],[428,926,3],[390,844,3],[375,812,3],[414,896,3],[414,896,2],[375,667,2]];
(async () => {
  const out = process.argv[2] || 'src', SVG = /<div id="splash"[^>]*>(<svg[\s\S]*?<\/svg>)/.exec(fs.readFileSync(path.join(__dirname, 'src/index.html'), 'utf8'))[1];
  const b = await chromium.launch(); const tags = [];
  const draw = async (w, h, d, file) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d });
    await p.setContent(`<style>body{margin:0;background:#1C1714;overflow:hidden}svg{position:absolute;left:50%;top:0;height:100%;transform:translateX(-50%)}</style>${SVG}`);
    await p.screenshot({ path: file }); await p.close();
  };
  for (const [w, h, d] of SIZES) {
    const f = `launch-${w}x${h}-${d}x.png`; await draw(w, h, d, path.join(out, f));
    tags.push(`<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="${f}">`);
  }
  if (process.argv[3]) await draw(1366, 1366, 2, process.argv[3]);
  await b.close(); console.log(tags.join('\n'));
})();
