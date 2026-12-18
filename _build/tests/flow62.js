// Keyboard round 3 (app thread 09, 2026-12-17): on the tap itself the runtime moves a field that the keyboard would cover
// above the expected keys and focuses it itself, so iOS finds it in view and doesn't pan. Checks, for the Round Name sheet
// and My Profile's Handicap: right after the tap the field is focused and its bottom sits above the guessed keys top;
// when the real keyboard (here 400px) reports, the field only glides a little (< 120px) and ends above the keys; the
// measured height is saved for next time.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
const port=process.argv[2]||8765;
async function run(hash,open,fld,name,guess){
  await p.goto('http://localhost:'+port+'/#'+hash);await p.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('mycaddie.kbh.'))localStorage.removeItem(k)});await p.reload();await p.waitForTimeout(1800);
  if(open)await open();
  const before=await p.evaluate(f=>Math.round(document.querySelector(f).getBoundingClientRect().bottom),fld);
  await p.locator(fld).first().tap();
  const a=await p.evaluate(f=>{const el=document.querySelector(f);return {focused:document.activeElement===el,bottom:Math.round(el.getBoundingClientRect().bottom)}},fld);
  const keysTop=956-Math.round(956*guess);
  ok(name+': focused and above the guessed keys right after the tap',a.focused&&a.bottom<=keysTop&&a.bottom<before,{before,...a,keysTop});
  await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>556});visualViewport.dispatchEvent(new Event('resize'))});
  await p.waitForTimeout(1500);
  const e=await p.evaluate(f=>({bottom:Math.round(document.querySelector(f).getBoundingClientRect().bottom),saved:localStorage.getItem('mycaddie.kbh.'+(document.querySelector(f).getAttribute('inputmode')==='decimal'?'num':'txt'))}),fld);
  ok(name+': small glide, ends above the keys, height saved',e.bottom<=556&&Math.abs(e.bottom-a.bottom)<120&&e.saved==='400',{a:a.bottom,...e});
  await p.evaluate(()=>{delete visualViewport.height;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(900);
}
await run('RoundRecord',async()=>{await p.locator('[data-screen=RoundRecord] button[aria-label^="Round name"]').first().tap();await p.waitForTimeout(800);},'[aria-labelledby=nm-title] input','Round Name sheet',0.44);
await run('Profile',null,'[data-screen=Profile] input[inputmode=decimal]','Handicap',0.38);
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
