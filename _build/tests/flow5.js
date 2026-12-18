const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs=[];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,200)); });
  await p.goto('http://localhost:8765/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(600);
  await p.goto('http://localhost:8765/#Main'); await p.reload(); await p.waitForTimeout(1500);
  await p.locator('[data-screen=Main] [aria-label="Open course map full screen"]').first().tap(); await p.waitForTimeout(800);
  for (const lab of ['Zoom in','Rotate to landscape','Close']) {
    const bx = await p.locator(`[data-screen=Main] button[aria-label="${lab}"]`).first().boundingBox();
    const hit = await p.evaluate(([x,y]) => { const e=document.elementFromPoint(x,y); return e && (e.closest('button')||e).outerHTML.slice(0,80); }, [bx.x+bx.width/2, bx.y+bx.height/2]);
    console.log(lab, JSON.stringify(bx), hit);
  }
  await p.screenshot({path:'/tmp/v_a.png'});
  const bx = await p.locator('[data-screen=Main] button[aria-label="Zoom in"]').first().boundingBox();
  await p.touchscreen.tap(bx.x+22, bx.y+22); await p.waitForTimeout(500);
  console.log('after zoom tap:', await p.locator('[data-screen=Main] button[aria-label="Zoom out"]').count());
  console.log(errs.join('\n')||'no errors'); await b.close();
})();
