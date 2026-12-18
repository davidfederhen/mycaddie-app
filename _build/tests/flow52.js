// My Round sideways = Full Scorecard (LANDVIEW RoundRecord); other screens still show "Turn your phone upright"
const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
const st=()=>p.evaluate(()=>({stack:DCApp.stack().map(s=>s.name||s),stage:document.getElementById('stage').className,turnup:document.body.classList.contains('turnup')}));
await p.goto(`http://localhost:${PORT}/#Settings`);await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(500);
await p.goto(`http://localhost:${PORT}/#Main`);await p.reload();await p.waitForTimeout(1500);
await p.setViewportSize({width:956,height:440});await p.waitForTimeout(1200);console.log('Home sideways',await st());
await p.setViewportSize({width:440,height:956});await p.waitForTimeout(1200);
await p.locator('[data-screen=Main] [aria-label$="Open round"]').first().click();await p.waitForTimeout(1200);console.log('opened',await st());
await p.setViewportSize({width:956,height:440});await p.waitForTimeout(1500);console.log('My Round sideways',await st());
await p.screenshot({path:'/tmp/f52-land.png'});
const vis=await p.evaluate(()=>{const r=document.querySelector('[data-screen=RoundRecord]');const t=r&&r.innerText;return {txt:(t||'').slice(0,160).replace(/\n/g,' | ')}});console.log(vis);
await p.setViewportSize({width:440,height:956});await p.waitForTimeout(1500);console.log('back upright',await st());
await p.screenshot({path:'/tmp/f52-port.png'});
// tap still works upright: back arrow
const back=p.locator('[data-screen=RoundRecord] [data-swipe-back]').first();await back.click().catch(e=>console.log('noclick'));await p.waitForTimeout(900);console.log('after back',await st());
console.log('errs',errs);await b.close();})();
