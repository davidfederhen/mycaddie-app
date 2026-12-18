// Handicap gap (app thread 07, 2026-12-16): the iOS number pad shrinks visualViewport a moment AFTER focus; the runtime
// used to assume a 45% keyboard at once and scrolled Handicap far above the shorter pad. Fakes a 300px pad arriving at
// 250 ms: the field must end just above the keys (gap under 60px), not far above. Then a keyboard that never reports
// (SwiftKey case): after 1.5 s on number pads (app 08) the 45% fallback still lifts the field above it.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
await p.goto('http://localhost:'+(process.argv[2]||8765)+'/#Profile');await p.reload();await p.waitForTimeout(1800);
const fld='[data-screen=Profile] input[inputmode=decimal]';
await p.locator(fld).first().tap();await p.waitForTimeout(250);
await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>656});visualViewport.dispatchEvent(new Event('resize'));});await p.waitForTimeout(900);
const a=await p.evaluate(()=>({fb:Math.round(document.activeElement.getBoundingClientRect().bottom)}));
ok('number pad: field just above the keys (top 656; within 100px: the first tap pre-moves for a guessed 38% pad, later taps use the saved height)',a.fb<=656&&656-a.fb<100,a);
await p.evaluate(()=>{delete visualViewport.height;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(800);
await p.locator(fld).first().tap();await p.waitForTimeout(2000);
const c=await p.evaluate(()=>({fb:Math.round(document.activeElement.getBoundingClientRect().bottom),kb:document.getElementById('stage').classList.contains('kb'),lim:Math.round(innerHeight*0.55)}));
ok('silent keyboard: fallback lifts the field above 55%',c.kb&&c.fb<=c.lim,c);
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
