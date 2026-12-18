const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:894},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/');await p.waitForTimeout(2000);
 await p.evaluate(()=>localStorage.setItem('mycaddie.debug','1'));await p.reload();await p.waitForTimeout(2000);
 await p.locator('[data-screen=Main] [aria-label="Open course map full screen"]').first().tap(); await p.waitForTimeout(800);
 await p.touchscreen.tap(200,500);await p.waitForTimeout(300);
 console.log(await p.evaluate(()=>document.getElementById('dcdbg').innerText));
 console.log('errs',errs);await p.screenshot({path:'/tmp/f10.png'});await b.close();})();
