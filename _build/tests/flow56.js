// Keyboard over an on-screen field (app thread 06, 2026-12-16): My Profile's Handicap sat behind the keys on iPhone.
// Fakes a 400px keyboard via visualViewport.height; the field must end above it, the bottom dock hides, all undone on blur.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
await p.goto('http://localhost:'+(process.argv[2]||8765)+'/#Profile');await p.reload();await p.waitForTimeout(1800);
await p.locator('[data-screen=Profile] input[inputmode=decimal]').first().tap();await p.waitForTimeout(100);
await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>556});visualViewport.dispatchEvent(new Event("resize"));});await p.waitForTimeout(1300);
const a=await p.evaluate(()=>({fb:Math.round(document.activeElement.getBoundingClientRect().bottom),dock:getComputedStyle(document.querySelector('[data-screen=Profile] [data-fold-dock]')).visibility}));
ok('field above the keys (top 556)',a.fb<=556,a);ok('dock hidden while typing',a.dock==='hidden',a);
await p.evaluate(()=>{delete visualViewport.height;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(700);
const c=await p.evaluate(()=>{const sc=document.querySelector('[data-screen=Profile] [data-ch-scroll]');return {st:sc.scrollTop,cls:sc.className,dock:getComputedStyle(document.querySelector('[data-screen=Profile] [data-fold-dock]')).visibility}});
ok('after blur: list back, no padding, dock visible',c.st===0&&c.cls===''&&c.dock==='visible',c);
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
