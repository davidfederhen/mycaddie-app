const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
await p.goto(`http://localhost:${PORT}/#Settings`);await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(400);
await p.goto(`http://localhost:${PORT}/#Play`);await p.reload();await p.waitForTimeout(1500);
await p.locator('[data-screen=Play]').getByText('Played',{exact:true}).first().click();await p.waitForTimeout(700);
const bx=await p.locator('[data-screen=Play] [data-swipe-row]').first().boundingBox();
await p.mouse.move(bx.x+150,bx.y+30);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(900);
await p.locator('[data-screen=Play]').getByText('Tee off',{exact:true}).last().click();
await p.waitForTimeout(400);console.log(await p.evaluate(()=>{const t=document.querySelector('[data-toast] > span').getBoundingClientRect();const h=[...document.querySelectorAll('[data-screen=Play] h1')].map(x=>{const r=x.getBoundingClientRect();return Math.round(r.top)+'-'+Math.round(r.bottom)+' '+x.textContent.trim()});return 'toast '+Math.round(t.top)+'-'+Math.round(t.bottom)+' h1 '+h.join(',')+' safe '+getComputedStyle(document.documentElement).getPropertyValue('--sat')}));
for(let k=0;k<0;k++){await p.waitForTimeout(40);console.log(await p.evaluate(()=>{const t=document.querySelector('[data-toast] > span');if(!t)return 'none';const cs=getComputedStyle(t);const r=t.getBoundingClientRect();return [cs.animationName,cs.animationDuration,cs.transform,cs.opacity,Math.round(r.top),t.textContent.trim()].join(' | ')}));}
await b.close();})();
