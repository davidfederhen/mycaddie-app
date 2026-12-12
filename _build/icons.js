const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const p = await b.newPage();
  const svg = require('fs').readFileSync(process.argv[2], 'utf8');
  for (const s of [512, 192, 180]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<html><body style="margin:0">${svg.replace('width="512" height="512"', `width="${s}" height="${s}"`)}</body></html>`);
    await p.screenshot({ path: `${process.argv[3]}/${s === 180 ? 'apple-touch-icon' : 'icon-' + s}.png` });
  }
  await b.close();
})();
