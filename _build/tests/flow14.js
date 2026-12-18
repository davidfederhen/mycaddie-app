const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200))});
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 const btn=p.locator('[aria-label="Find a course"]').first(); console.log('search btn',await btn.count());
 await btn.tap();await p.waitForTimeout(800);
 const inp=p.locator('[data-screen=Course] input').first(); await inp.fill('Berlin');await p.waitForTimeout(800);
 console.log((await p.locator('[data-screen=Course] [data-search-list]').innerText()).slice(0,200));console.log(await p.evaluate(()=>{const l=document.querySelector('[data-screen=Course] [data-search-list]');return l?[l.children.length,l.scrollHeight,l.clientHeight,getComputedStyle(l).overscrollBehaviorY]:'none'}));
 await p.screenshot({path:'/tmp/f14.png'});console.log(errs);await b.close();})();
