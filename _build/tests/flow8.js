const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/');await p.waitForTimeout(2500);
 const t=p.locator('[data-screen="Main"] [data-ch-title]').first();
 for(let i=0;i<5;i++){await t.click();await p.waitForTimeout(100);}
 await p.waitForTimeout(300);
 await p.mouse.click(200,400);await p.waitForTimeout(300);
 console.log(await p.evaluate(()=>{const d=document.getElementById('dcdbg');return d?(getComputedStyle(d).display+'|'+d.innerText.slice(0,600)):'none'}));
 console.log('errs',errs);
 await p.screenshot({path:'/tmp/dbg.png'});await b.close();})();
