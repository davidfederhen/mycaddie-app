// node icons.js <icon.svg> <outdir>: renders icon-512.png, icon-192.png, apple-touch-icon.png (180) from any square SVG.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const svg = require('fs').readFileSync(process.argv[2], 'utf8');
  for (const s of [512, 192, 180]) {
    await p.setViewportSize({ width: s, height: s });
    const sized = svg.replace(/<svg([^>]*?)\swidth="\d+"\s+height="\d+"/, '<svg$1').replace('<svg', `<svg width="${s}" height="${s}"`);
    await p.setContent(`<html><body style="margin:0">${sized}</body></html>`);
    await p.screenshot({ path: `${process.argv[3]}/${s === 180 ? 'apple-touch-icon' : 'icon-' + s}.png` });
  }
  await b.close();
})();
