// My Round Photos card: no photos = slim card with an "Add photos" link and no strip; 1 photo = strip with the
// Add tile peeking in at the right; tapping the photo offers Cover photo / Delete photo.
// Rewritten 2026-12-15 (app thread 05): the old script dragged a strip that only exists once photos are added.
// The drag-scroll check now lives in flow53.js. Prints PASS/FAIL per check; exit code 1 on any FAIL.
const { chromium } = require('playwright');
(async () => {
  const PORT = process.argv[2] || 8765; const U = `http://localhost:${PORT}`;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });
  const errs = []; let fails = 0; p.on('pageerror', e => errs.push(e.message));
  const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); };
  const R = '[data-screen=RoundRecord]';
  await p.goto(U + '/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(400);
  await p.goto(U + '/#Main'); await p.reload(); await p.waitForTimeout(1500);
  await p.locator('[data-screen=Main] [aria-label$="Open round"]').first().click(); await p.waitForTimeout(1000);

  const sec = p.locator(`${R} section[aria-label=Photos]`).first();
  ok('Photos card is there', await sec.count() === 1);
  ok('no photos: no strip', await p.locator(`${R} .rrstrip`).count() === 0);
  ok('no photos: "Add photos" link', (await sec.innerText()).includes('Add photos'));

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await sec.locator('input[type=file]').first().setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }]); await p.waitForTimeout(1500);
  // Since canvas 1797385293 (design 06) a crop screen opens after picking photos; confirm it with its right-hand button.
  for (let i = 0; i < 3 && await p.locator(`${R} [aria-labelledby=crop-title]`).count(); i++) {
    const btns = p.locator(`${R} [aria-labelledby=crop-title] button`); const lab = await btns.last().innerText();
    console.log('crop screen: tapping', JSON.stringify(lab)); await btns.last().click(); await p.waitForTimeout(900);
  }
  ok('crop screen closed', await p.locator(`${R} [aria-labelledby=crop-title]`).count() === 0);
  const I = await p.evaluate((R) => {
    const s = document.querySelector(R + ' .rrstrip'); if (!s) return null;
    const add = s.querySelector('[aria-label="Add more photos"]'); const a = add && add.getBoundingClientRect();
    return { imgs: s.querySelectorAll('img').length, addLeft: a && Math.round(a.left), vw: innerWidth };
  }, R);
  ok('1 photo: strip with 1 photo', I && I.imgs === 1, I);
  ok('1 photo: Add tile peeks in at the right', I && I.addLeft !== null && I.addLeft < I.vw && I.addLeft > I.vw / 2, I);

  await p.locator(`${R} .rrstrip button[aria-label^="Photo 1"]`).first().click(); await p.waitForTimeout(800);
  const menu = await p.evaluate((R) => [...document.querySelectorAll(R + ' [aria-modal=true], ' + R + ' [role=dialog]')].map(d => d.innerText).join(' | '), R);
  ok('tap photo: Cover photo and Delete photo offered', menu.includes('Cover photo') && menu.includes('Delete photo'), menu.slice(0, 120));

  ok('no page errors', errs.length === 0, errs);
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
