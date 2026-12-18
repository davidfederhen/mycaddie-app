const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});p.on('console',m=>console.log('C',m.text().slice(0,200)));p.on('pageerror',e=>console.log('E',e.message));
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');
 for(let i=0;i<5;i++){console.log(await p.evaluate(()=>{const h=document.querySelector('[data-app-head]');const s=document.querySelector('[data-screen=Course] [data-sheet]');return [!!h,h&&h.className,h&&Math.round(h.getBoundingClientRect().left),s&&Math.round(s.getBoundingClientRect().left),s&&getComputedStyle(s).animationName,document.querySelectorAll('.dc-headfx').length].join(' ')}));await p.waitForTimeout(40);}
 await b.close();})();
