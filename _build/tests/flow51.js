const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--disable-features=OverscrollHistoryNavigation','--overscroll-history-navigation=0']});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto(`http://localhost:${PORT}/#Stats`);await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));await p.reload();await p.waitForTimeout(1500);
await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
await p.locator('[data-screen=Stats]').getByText('Enter manually').first().click();await p.waitForTimeout(900);
await p.locator('[data-screen=Stats]').getByText('Choose a course').first().click();await p.waitForTimeout(900);
const inp=p.locator('[data-screen=Stats] input[type=search], [data-screen=Stats] input[placeholder*="earch"]').first();console.log('inputs',await inp.count());
await inp.fill('Wannsee');await p.waitForTimeout(800);
await p.screenshot({path:'/tmp/f51b.png'});
await p.locator('[data-screen=Stats]').getByText('Golf & Country Club').first().click();await p.waitForTimeout(900);
await p.locator('[data-screen=Stats]').getByText('18 holes',{exact:true}).first().click();await p.waitForTimeout(900);console.log('stack',await st());
if(!(await p.locator('[data-screen=Stats] [role=radiogroup][aria-label=Tee]').count())){console.log(await p.evaluate(()=>document.querySelector('[data-screen=Stats]').innerText.split('Find a Course').pop().slice(0,300)));}
await p.screenshot({path:'/tmp/f51a.png'});
const g='[data-screen=Stats] [role=radiogroup][aria-label=Tee]';
const info=()=>p.evaluate(g=>{const e=document.querySelector(g);if(!e)return 'no strip';const r=e.getBoundingClientRect();return {n:e.children.length,sl:Math.round(e.scrollLeft),sw:e.scrollWidth,cw:e.clientWidth,top:Math.round(r.top),h:Math.round(r.height)}},g);
let I=await info();console.log('strip',I);
if(typeof I==='object'){const y=I.top+I.h/2;const cdp=await p.context().newCDPSession(p);
const t=async(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
// middle drag left
await t('touchStart',300);for(let i=1;i<=15;i++){await t('touchMove',300-i*15);await p.waitForTimeout(16);}await t('touchEnd');await p.waitForTimeout(800);
console.log('after mid drag left',await info(),await st(), await p.evaluate(()=>!!document.querySelector('[data-screen=Stats] [role=radiogroup][aria-label=Tee]')));
// middle drag right
await t('touchStart',100);for(let i=1;i<=15;i++){await t('touchMove',100+i*15);await p.waitForTimeout(16);}await t('touchEnd');await p.waitForTimeout(800);
console.log('after mid drag right',await info(),await st());
// edge drag right
await t('touchStart',6);for(let i=1;i<=15;i++){await t('touchMove',6+i*20);await p.waitForTimeout(16);}await t('touchEnd');await p.waitForTimeout(1000);
console.log('after edge drag right',await info(),await st());
await p.screenshot({path:'/tmp/f51c.png'});}
console.log('errs',errs);await b.close();})();
