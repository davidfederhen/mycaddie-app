const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/#Main');await p.evaluate(()=>localStorage.setItem('mycaddie.debug','1'));await p.reload();await p.waitForTimeout(1500);
 await p.click('#dcsi');await p.waitForTimeout(900);console.log(await p.evaluate(()=>DCApp.stack()));
 await p.locator('[data-screen=SignIn] a[href="Legal.dc.html"]').first().click();await p.waitForTimeout(900);console.log(await p.evaluate(()=>DCApp.stack()));
 await p.screenshot({path:'/tmp/f33.png'});
 await p.click('#dcca');await p.waitForTimeout(900);console.log(await p.evaluate(()=>DCApp.stack()));
 console.log(errs);await b.close();})();
