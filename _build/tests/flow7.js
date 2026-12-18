const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs=[];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,200)); });
  p.on('framenavigated', f => { if (f === p.mainFrame()) console.log('NAV', f.url()); });
  await p.goto('http://localhost:8765/#Stats'); await p.waitForTimeout(800);
  await p.evaluate("DCApp.go('RoundRecord')"); await p.waitForTimeout(800);
  console.log(await p.evaluate('DCApp.stack()'));
  await p.locator('[data-screen=RoundRecord] [aria-label*="Hole 3"]').first().click(); await p.waitForTimeout(800);
  await p.locator('[data-screen=RoundRecord] [aria-label="Raise score"]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-screen=RoundRecord] [aria-label="Close hole entry"]').first().click(); await p.waitForTimeout(900);
  console.log(await p.evaluate("[DCApp.stack(), [...document.querySelectorAll('[data-swipe-back]')].map(a=>a.outerHTML.slice(0,120))]")); await p.locator('[data-screen=RoundRecord] [data-swipe-back]').first().click(); await p.waitForTimeout(600);
  console.log('dialog:', await p.locator('[data-screen=RoundRecord]').getByText('Leave open').count());
  await p.locator('[data-screen=RoundRecord]').getByText('Leave open').first().click(); await p.waitForTimeout(900);
  console.log(await p.evaluate('DCApp.stack()'), p.url());
  console.log(errs.join('\n')||'no errors'); await b.close();
})();
