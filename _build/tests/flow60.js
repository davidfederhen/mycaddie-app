// Keyboard jump (app thread 08, 2026-12-17, build 42926abaf466): iOS pans the page up while its keyboard slides in; the
// runtime snapped the page back and then moved the sheet/list up again, so the screen jumped. Fakes an iOS pan of 150px
// (visualViewport.offsetTop) with the keyboard up: the focused field must stay where the pan put it (within 30px) in
// the frame the page is reset, for a sheet field (Round Name) and an on-screen field (Handicap).
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
const port=process.argv[2]||8765;
async function run(hash,open,fld,name){
  await p.goto('http://localhost:'+port+'/#'+hash);await p.reload();await p.waitForTimeout(1800);
  if(open)await open();
  await p.locator(fld).first().tap();await p.waitForTimeout(100);
  // keyboard up (400px) with iOS having panned the page by 150px: the field shows 150px higher than in the layout
  const r=await p.evaluate(()=>{const before=Math.round(document.activeElement.getBoundingClientRect().bottom)-150;
    Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>556});Object.defineProperty(visualViewport,'offsetTop',{configurable:true,get:()=>window.__pan||0});
    window.__pan=150;visualViewport.dispatchEvent(new Event('resize'));window.__pan=0;
    return {seen:before,after:Math.round(document.activeElement.getBoundingClientRect().bottom)}});
  ok(name+': field stays where iOS put it',Math.abs(r.after-r.seen)<=30,r);
  await p.waitForTimeout(900);
  const e=await p.evaluate(()=>Math.round(document.activeElement.getBoundingClientRect().bottom));ok(name+': settles above the keys',e<=556,{e});
  await p.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(700);
}
await run('RoundRecord',async()=>{await p.locator('[data-screen=RoundRecord] button[aria-label^="Round name"]').first().tap();await p.waitForTimeout(800);},'[aria-labelledby=nm-title] input','Round Name sheet');
await run('Profile',null,'[data-screen=Profile] input[inputmode=decimal]','Handicap');
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
