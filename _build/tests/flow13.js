const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200))});
 await p.goto('http://localhost:8765/#Profile');await p.waitForTimeout(1500);
 console.log(await p.evaluate(()=>[DCApp.stack().map(s=>s.name||s), document.querySelector('[data-screen=Profile]')?.innerText.slice(0,400)]));
 await p.screenshot({path:'/tmp/f13.png'});console.log(errs);await b.close();})();
