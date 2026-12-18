const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs=[];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,200)); });
  const shot = async (n) => p.screenshot({path:'/tmp/m'+n+'.png'});
  await p.goto('http://localhost:8765/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(600);
  await p.goto('http://localhost:8765/#Main'); await p.reload(); await p.waitForTimeout(1500);
  await shot(1);
  const lab = await p.locator('[data-screen=Main] [aria-label]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')).slice(0,30));
  console.log(lab);
  await p.locator('[data-screen=Main] [aria-label*="Scorecard"], [data-screen=Main] [aria-label*="scorecard"]').first().click(); await p.waitForTimeout(800);
  await shot(2);
  await p.locator('[data-screen=Main] [aria-label*="otate"]').first().click().catch(()=>{}); await p.waitForTimeout(800);
  await shot(3);
  console.log(errs.join('\n')||'no errors'); await b.close();
})();
