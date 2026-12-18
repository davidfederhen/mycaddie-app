// Home media viewer is the one sideways screen besides the Full Scorecard (LANDVIEW Main: open aria-modal dialog).
// Rewritten 2026-12-15 (app thread 05): the old script kept tapping while sideways after closing the viewer,
// but the app then correctly shows "Turn your phone upright". Prints PASS/FAIL per check; exit code 1 on any FAIL.
const { chromium } = require('playwright');
(async () => {
  const PORT = process.argv[2] || 8765; const U = `http://localhost:${PORT}`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); };
  const st = () => p.evaluate(() => ({ stage: document.getElementById('stage').className, turnup: document.body.classList.contains('turnup'), viewer: document.querySelectorAll('[data-screen=Main] [role=dialog]').length }));
  const up = async () => { await p.setViewportSize({ width: 440, height: 956 }); await p.waitForTimeout(1200); };
  const side = async () => { await p.setViewportSize({ width: 956, height: 440 }); await p.waitForTimeout(1200); };
  const tapHit = async (label) => { // tap the button's centre and report what the finger actually hit
    const bx = await p.locator(`[data-screen=Main] button[aria-label="${label}"]`).first().boundingBox();
    const x = bx.x + bx.width / 2, y = bx.y + bx.height / 2;
    const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.closest('button') || e).getAttribute('aria-label'); }, [x, y]);
    await p.touchscreen.tap(x, y); await p.waitForTimeout(700); return hit;
  };

  await p.goto(U + '/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(600);
  await p.goto(U + '/#Main'); await p.reload(); await p.waitForTimeout(1500);

  // 1. Home itself sideways: turn-upright screen, not landscape
  await side(); let s = await st(); ok('Home sideways shows "Turn your phone upright"', s.turnup && s.stage !== 'land', s); await up();

  // 2. Highlights viewer: goes landscape, Close works sideways, then the app asks to turn upright
  await p.locator('[data-screen=Main] [aria-label="Open highlights full screen"]').first().tap(); await p.waitForTimeout(900);
  ok('highlights viewer opens', (await st()).viewer === 1);
  await side(); s = await st(); ok('viewer sideways goes landscape', s.stage === 'land' && !s.turnup, s);
  let hit = await tapHit('Close'); s = await st();
  ok('Close tap hits Close and closes viewer', hit === 'Close' && s.viewer === 0, { hit, ...s });
  ok('after closing sideways: "Turn your phone upright"', s.turnup && s.stage !== 'land', s);
  await up(); s = await st(); ok('upright again: normal Home', !s.turnup && s.stage !== 'land', s);

  // 3. Scorecard viewer: open upright, rotate, Zoom in and Close take taps where they are drawn
  await p.locator('[data-screen=Main] [aria-label="Open scorecard full screen"]').first().tap(); await p.waitForTimeout(900);
  await side(); s = await st(); ok('scorecard viewer sideways goes landscape', s.stage === 'land' && s.viewer === 1, s);
  hit = await tapHit('Zoom in'); ok('Zoom in tap hits Zoom in, viewer stays open', hit === 'Zoom in' && (await st()).viewer === 1, { hit });
  hit = await tapHit('Close'); s = await st(); ok('Close tap hits Close and closes viewer', hit === 'Close' && s.viewer === 0, { hit, ...s });
  await up(); s = await st(); ok('upright again: normal Home', !s.turnup && s.stage !== 'land', s);

  ok('no page errors', errs.length === 0, errs);
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
