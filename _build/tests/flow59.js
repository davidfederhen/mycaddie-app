// Rocky Handicap scroll (app thread 08, 2026-12-16, build 42b146503232): the keyboard slides up in steps, and each
// visualViewport step used to jump the list a little. Animates a 340px keyboard in 8 steps; the list must move once,
// only one way (no up-and-back), and end with the field just above the keys.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
await p.goto('http://localhost:'+(process.argv[2]||8765)+'/#Profile');await p.reload();await p.waitForTimeout(1800);
await p.evaluate(()=>{const sc=document.querySelector('[data-screen=Profile] [data-ch-scroll]');window.__st=[];const t0=performance.now();(function rec(){window.__st.push(Math.round(sc.scrollTop));if(performance.now()-t0<2500)requestAnimationFrame(rec)})();});
await p.locator('[data-screen=Profile] input[inputmode=decimal]').first().tap();
for(let i=1;i<=8;i++){await p.waitForTimeout(35);await p.evaluate(h=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>h});visualViewport.dispatchEvent(new Event('resize'));},956-Math.round(340*i/8));}
await p.waitForTimeout(2600);
const r=await p.evaluate(()=>{const s=window.__st;let ups=0,downs=0,changes=0;for(let i=1;i<s.length;i++){if(s[i]>s[i-1])ups++;if(s[i]<s[i-1])downs++;}return {first:s[0],last:s[s.length-1],ups,downs,fb:Math.round(document.activeElement.getBoundingClientRect().bottom)}});
ok('list moves one way only',r.downs===0,r);ok('field ends just above the keys (top 616)',r.fb<=616&&616-r.fb<60,r);
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
