const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const ctx=await b.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const p=await ctx.newPage();
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(700);
 if(process.argv[2]!=='search'){
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1500);}
 await p.mouse.move(6,300);await p.mouse.down();
 const ts=[];
 for(let i=0;i<30;i++){const t=await p.evaluate(async(x)=>{const t0=performance.now();
   window.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:300,bubbles:true,pointerType:'mouse'}));
   await new Promise(r=>setTimeout(r,0)); return performance.now()-t0;}, 20+i*10); ts.push(t);}
 await p.mouse.up();
 ts.sort((a,b)=>a-b); console.log('median ms per move', ts[15].toFixed(1), 'max', ts[29].toFixed(1));
 await b.close();})();
