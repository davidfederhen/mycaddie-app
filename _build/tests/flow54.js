// Top inset guard (dcapp.js topGuard). Since 2026-12-16 the stage follows the live safe-area inset (a stored max put headers 62pt too low); page pan reset when no keyboard is up.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
const top=()=>p.evaluate(()=>Math.round(document.getElementById('stage').getBoundingClientRect().top));
await p.goto('http://localhost:'+(process.argv[2]||8765)+'/#Main');await p.waitForTimeout(1500);
ok('no stored inset: stage at -50 (env 0 in Chrome)',await top()===-50,await top());
await p.evaluate(()=>localStorage.setItem('mycaddie.insetTop','59'));await p.reload();await p.waitForTimeout(1500);
ok('old stored inset 59 is ignored and removed: stage at -50',await top()===-50&&await p.evaluate(()=>localStorage.getItem('mycaddie.insetTop'))===null,await top());
await p.setViewportSize({width:956,height:440});await p.waitForTimeout(1200);
ok('sideways: guard off',(await p.evaluate(()=>document.getElementById('stage').style.top))==='',null);
await p.setViewportSize({width:440,height:956});await p.waitForTimeout(1500);
ok('upright again: stage at -50',await top()===-50,await top());
await p.evaluate(()=>{document.body.style.height='3000px';});
await p.evaluate(()=>{window.scrollTo(0,40);window.dispatchEvent(new Event('resize'))});await p.waitForTimeout(500);
ok('page panned up is reset',(await p.evaluate(()=>window.scrollY))===0,await p.evaluate(()=>window.scrollY));
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
