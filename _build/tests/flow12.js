const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:894},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/');await p.waitForTimeout(1500);
 await p.evaluate(()=>localStorage.setItem('mycaddie.debug','1'));await p.reload();await p.waitForTimeout(1500);
 await p.locator('[data-screen=Main] [aria-label="Open highlights full screen"]').first().tap(); await p.waitForTimeout(800);
 const sl=await p.evaluate(()=>document.getElementById('mc-viewer-strip').scrollLeft);
 await p.setViewportSize({width:956,height:440});await p.waitForTimeout(1500);
 console.log('strip before',sl,'after',await p.evaluate(()=>document.getElementById('mc-viewer-strip').scrollLeft));
 const bx=await p.locator('[data-screen=Main] button[aria-label="Zoom in"]').first().boundingBox();
 await p.touchscreen.tap(bx.x+22,bx.y+22);await p.waitForTimeout(500);
 console.log(await p.evaluate(()=>document.getElementById('dcdbg').innerText.split('\n').slice(0,5).join('\n')));
 await p.tap('#dcfx');await p.waitForTimeout(300);
 console.log(await p.evaluate(()=>localStorage.getItem('mycaddie.rotfix')));
 console.log('errs',errs);await p.screenshot({path:'/tmp/f12.png'});await b.close();})();
