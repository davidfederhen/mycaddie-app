const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs=[];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,200)); });
  const shot = async (n) => p.screenshot({path:'/tmp/g'+n+'.png'});
  await p.goto('http://localhost:8765/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(800);
  await shot(1);
  await p.goto('http://localhost:8765/#Stats'); await p.reload(); await p.waitForTimeout(800); await p.waitForTimeout(600);
  await shot(2);
  await p.locator('[data-screen=Stats]').getByText('Past Rounds').first().click(); await p.waitForTimeout(600);
  await shot(3);
  await p.locator('[data-screen=Stats] a[href="RoundRecord.dc.html"]').nth(1).click(); await p.waitForTimeout(900);
  console.log(await p.evaluate('DCApp.stack()'));
  await shot(4);
  // open a hole: tap score cell of hole 3
  const cells = p.locator('[data-screen=RoundRecord] button');
  console.log('buttons', await cells.count());
  await p.locator('[data-screen=RoundRecord]').getByText('Tap a hole to edit').first().scrollIntoViewIfNeeded();
  await p.mouse.click(200, 360); await p.waitForTimeout(800);
  await shot(5);
  await p.goto('http://localhost:8765/#Main'); await p.waitForTimeout(1000); await shot(6);
  console.log(errs.join('\n')||'no errors'); await b.close();
})();
