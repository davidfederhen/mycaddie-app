// Round Name sheet under the keyboard (app thread 08, 2026-12-16, build 115bc5431726): the field cleared the keys but the
// sheet's Type tiles stayed hidden. A short sheet must now sit whole on the keys (fake 400px keyboard, then a silent one).
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
await p.goto('http://localhost:'+(process.argv[2]||8765)+'/#RoundRecord');await p.reload();await p.waitForTimeout(2000);
await p.locator('[data-screen=RoundRecord] button[aria-label^="Round name"]').first().tap();await p.waitForTimeout(800);
const inp='[aria-labelledby=nm-title] input', box=()=>p.evaluate(()=>{const r=document.querySelector('[aria-labelledby=nm-title]').getBoundingClientRect();return {top:Math.round(r.top),bot:Math.round(r.bottom)}});
await p.locator(inp).tap();await p.waitForTimeout(100);
await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>556});visualViewport.dispatchEvent(new Event('resize'));});await p.waitForTimeout(800);
const a=await box();ok('sheet sits on the keys (top 556)',a.bot<=557&&a.bot>=540&&a.top>=60,a);
await p.evaluate(()=>{delete visualViewport.height;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(800);
await p.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('mycaddie.kbh.'))localStorage.removeItem(k)});await p.locator(inp).tap();await p.waitForTimeout(1300);
const c=await box(),lim=Math.round(956*0.57);ok('silent keyboard (no saved height): sheet above the guessed keys',c.bot<=lim+1&&c.top>=60,{...c,lim});
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
