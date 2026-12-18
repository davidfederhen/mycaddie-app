const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:894},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/');await p.waitForTimeout(1500);
 await p.evaluate(()=>localStorage.setItem('mycaddie.debug','1'));await p.reload();await p.waitForTimeout(1500);
 await p.tap('#dcrt');await p.waitForTimeout(1000);console.log(p.url());
 await p.tap('#a');await p.setViewportSize({width:956,height:440});await p.waitForTimeout(300);await p.tap('#b');
 console.log(await p.textContent('#log'));
 await p.tap('#back');await p.waitForTimeout(1500);console.log(p.url(), await p.locator('[data-screen=Main]').count());
 await b.close();})();
