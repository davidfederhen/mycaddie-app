const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const ctx=await b.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const p=await ctx.newPage(); const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/#Settings');await p.waitForTimeout(1200);
 await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(500);
 await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));
 await p.goto('http://localhost:8765/#Stats');await p.reload();await p.waitForTimeout(1200);
 const row=p.locator('[data-screen=Stats] [data-swipe-row]').nth(1); const bx=await row.boundingBox(); console.log('row',JSON.stringify(bx));
 await p.evaluate(()=>{window.__ev=[];['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','gotpointercapture'].forEach(t=>document.addEventListener(t,e=>{if(window.__ev.length<40&&t!=='pointermove')window.__ev.push(t+':'+(e.target.nodeName||'')+(e.target.hasAttribute&&e.target.hasAttribute('data-swipe-row')?'[row]':''))},true))});
 const c=await ctx.newCDPSession(p); const y=bx.y+bx.height/2; let x=bx.x+bx.width-40;
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 for(let i=0;i<12;i++){x-=12;await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});await p.waitForTimeout(16);}
 await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(500);
 console.log(await p.evaluate(()=>window.__ev.join(' ')));
 console.log('row transform', await row.evaluate(e=>[...e.querySelectorAll('*')].concat([e]).map(n=>n.style.transform).filter(Boolean).slice(0,3)));
 await p.screenshot({path:'/tmp/f15.png'});console.log(errs);await b.close();})();
