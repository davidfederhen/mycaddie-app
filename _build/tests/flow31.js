const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Stats');await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));await p.reload();await p.waitForTimeout(1500);
 await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);await p.screenshot({path:'/tmp/f31a.png'});
 await p.goto('http://localhost:8765/#Play');await p.reload();await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(900);await p.screenshot({path:'/tmp/f31b.png'});
 console.log(await p.evaluate(()=>{const r=document.querySelector('[data-screen=Course] [data-ch-root]');return getComputedStyle(r).backgroundColor}));
 await b.close();})();
