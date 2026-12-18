// Keyboard jump, round 2 (app thread 09, 2026-12-17, build ba978c0c48e9): iOS ignores scrollTo(0,0) while its keyboard
// slides in, so handing the pan over mid-animation counted it twice. Fakes iOS: the keyboard slides in over 450 ms with
// visualViewport events every 50 ms and a 150px page pan that only scrollTo after the slide can reset. Checks: nothing
// in the layout moves during the slide; after it, the field shows where iOS put it (within 30px) once the pan is gone;
// it ends above the keys (with the round-3 tap pre-move switched off: mycaddie.kbpre=off, so iOS's pan is still handled). A step over 100px in 20 ms = the pan counted twice (the 0.22s sheet glide steps ~80px). Replaces flow60 (which expected the hand-over in the first frame).
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+' '+JSON.stringify(i))};
const port=process.argv[2]||8765;
async function run(hash,open,fld,name){
  await p.goto('http://localhost:'+port+'/#'+hash);await p.reload();await p.waitForTimeout(1800);
  if(open)await open();
  await p.evaluate(()=>{window.__pan=0;window.__h=956;window.__anim=true;
    Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>window.__h});
    Object.defineProperty(visualViewport,'offsetTop',{configurable:true,get:()=>window.__pan});
    const st=window.scrollTo.bind(window);window.scrollTo=function(){if(!window.__anim)window.__pan=0;return st.apply(window,arguments)};});
  await p.evaluate(()=>localStorage.setItem('mycaddie.kbpre','off'));await p.locator(fld).first().tap();
  const r=await p.evaluate(async()=>{const el=document.activeElement,y0=Math.round(el.getBoundingClientRect().bottom),ys=[];
    for(let i=1;i<=9;i++){window.__h=956-Math.round(400*i/9);window.__pan=Math.round(150*i/9);visualViewport.dispatchEvent(new Event('resize'));visualViewport.dispatchEvent(new Event('scroll'));
      await new Promise(r=>setTimeout(r,50));ys.push(Math.round(el.getBoundingClientRect().bottom));}
    window.__anim=false;const seen=Math.round(el.getBoundingClientRect().bottom)-window.__pan,vis=[seen];
    for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,20));vis.push(Math.round(el.getBoundingClientRect().bottom)-window.__pan);}
    let maxStep=0,ups=0,downs=0;for(let i=1;i<vis.length;i++){const d=vis[i]-vis[i-1];maxStep=Math.max(maxStep,Math.abs(d));if(d<-3)ups++;if(d>3)downs++;}
    return {y0,ys,seen,pan:window.__pan,maxStep,ups,downs,vis:vis.filter((v,i)=>i%5==0)}});
  ok(name+': layout still during the slide',r.ys.every(y=>Math.abs(y-r.y0)<=2),r);
  ok(name+': pan handed over',r.pan===0,r);
  ok(name+': no jump after the slide, one direction only',r.maxStep<=100&&!(r.ups&&r.downs),r);
  await p.waitForTimeout(900);
  const e=await p.evaluate(()=>Math.round(document.activeElement.getBoundingClientRect().bottom)-window.__pan);ok(name+': settles above the keys',e<=556,{e});
  await p.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;document.activeElement.blur();visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(700);
}
await run('RoundRecord',async()=>{await p.locator('[data-screen=RoundRecord] button[aria-label^="Round name"]').first().tap();await p.waitForTimeout(800);},'[aria-labelledby=nm-title] input','Round Name sheet');
await run('Profile',null,'[data-screen=Profile] input[inputmode=decimal]','Handicap');
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
