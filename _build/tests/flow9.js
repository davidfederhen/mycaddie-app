const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 440, height: 894 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/#Settings'); await p.waitForTimeout(800);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click(); await p.waitForTimeout(600);
  await p.goto('http://localhost:8765/#Main'); await p.reload(); await p.waitForTimeout(800); await p.waitForTimeout(700);
  await p.locator('[data-screen=Main] [aria-label="Open course map full screen"]').first().tap(); await p.waitForTimeout(800);
  const probe = async (tag) => console.log(tag, await p.evaluate(() => {
    const out=[]; for (const lab of ['Close','Zoom in','Zoom out','Rotate to landscape','Back to portrait']) {
      const bt=[...document.querySelectorAll('[data-screen=Main] button')].find(x=>x.getAttribute('aria-label')===lab); if(!bt) continue;
      const r=bt.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2;
      const st=document.elementsFromPoint(cx,cy).slice(0,4).map(e=>e.nodeName+'.'+(e.getAttribute('style')||'').slice(0,60));
      out.push(lab+' @'+Math.round(cx)+','+Math.round(cy)+' -> '+st.join(' | '));
    } return [document.getElementById('stage').className, innerWidth+'x'+innerHeight].concat(out).join('\n  ');
  }));
  await probe('portrait');
  await p.locator('[data-screen=Main] button[aria-label="Zoom in"]').first().tap(); await p.waitForTimeout(500);
  await probe('portrait zoomed');
  await p.setViewportSize({ width: 956, height: 440 }); await p.waitForTimeout(1200);
  await probe('land');
  await p.locator('[data-screen=Main] button[aria-label="Zoom in"]').first().tap().catch(e=>console.log('tap fail'));await p.waitForTimeout(500);
  await probe('land after zoom tap');
  await p.setViewportSize({ width: 440, height: 894 }); await p.waitForTimeout(1200);
  await probe('back portrait');
  await p.screenshot({path:'/tmp/f9.png'});
  console.log(errs); await b.close();
})();
