const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:894},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1200);
 await p.setViewportSize({width:956,height:440});await p.waitForTimeout(1200);
 console.log(await p.evaluate(()=>[document.body.className,getComputedStyle(document.getElementById('turnup')).display]));
 await p.screenshot({path:'/tmp/f17.png'});
 await p.setViewportSize({width:440,height:894});await p.waitForTimeout(1200);
 console.log(await p.evaluate(()=>[document.body.className,getComputedStyle(document.getElementById('turnup')).display]));
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(600);
 console.log(errs);await b.close();})();
