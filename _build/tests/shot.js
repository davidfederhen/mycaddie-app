// usage: node shot.js <out.png> [steps json]  steps: [{click:"selector"}|{wait:ms}|{eval:"js"}|{shot:"file"}|{hash:"Screen"}]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  const steps = JSON.parse(process.argv[3] || '[]');
  const url = 'http://localhost:8765/' + (process.env.HASH ? '#' + process.env.HASH : '');
  if (process.env.SEED) { await p.goto('http://localhost:8765/robots.txt').catch(()=>{}); await p.evaluate(process.env.SEED); }
  await p.goto(url); await p.waitForTimeout(1200);
  for (const s of steps) {
    if (s.click) { try { await p.locator(s.click).first().click({ timeout: 3000 }); } catch (e) { errs.push('click failed ' + s.click + ' ' + e.message.split('\n')[0]); } }
    if (s.tap) { await p.touchscreen.tap(s.tap[0], s.tap[1]); }
    if (s.drag) { const [x0,y0,x1,y1,hold]=s.drag; await p.mouse.move(x0,y0); await p.mouse.down(); for(let i=1;i<=10;i++){ await p.mouse.move(x0+(x1-x0)*i/10, y0+(y1-y0)*i/10); await p.waitForTimeout(16);} if (hold) { await p.screenshot({path: hold}); } await p.mouse.up(); }
    if (s.wait) await p.waitForTimeout(s.wait);
    if (s.eval) { try { const r = await p.evaluate(s.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r).slice(0, 2000)); } catch (e) { errs.push('eval ' + e.message); } }
    if (s.shot) await p.screenshot({ path: s.shot });
  }
  await p.waitForTimeout(500);
  await p.screenshot({ path: process.argv[2] });
  console.log(errs.join('\n') || 'no errors');
  await b.close();
})();
