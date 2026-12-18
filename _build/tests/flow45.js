// Current Location › club row › Club Info › swipe back to Play: header frames
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto('http://localhost:8765/#Settings');await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(500);
await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('mycaddie.data')||'{}');d.homeCourse='de-berlin-pankow-golf-resort/sepp-maier';localStorage.setItem('mycaddie.data',JSON.stringify(d));localStorage.setItem('mycaddie.protoAt','1');});
await p.goto('http://localhost:8765/#Play');await p.reload();await p.waitForTimeout(1500);
const btn=p.locator('[data-screen=Play] button[aria-label]').filter({hasText:/./}).first();
const lab=await p.evaluate(()=>[...document.querySelectorAll('[data-screen=Play] button[aria-label]')].map(b=>b.getAttribute('aria-label')).slice(0,8));console.log('labels',lab);
const here=p.locator('[data-screen=Play] button[aria-label^="Open Club Info"]').first();
await here.click();await p.waitForTimeout(1300);
console.log('stack',await st(),(await p.locator('[data-screen=Course]').innerText()).slice(0,80).replace(/\n/g,' | '));
const shot=n=>p.screenshot({path:`/tmp/h${n}.png`,clip:{x:0,y:0,width:440,height:200}});
await shot(0);
const cdp=await p.context().newCDPSession(p);const t=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
await t('touchStart',8,500);for(let i=1;i<=6;i++){await t('touchMove',8+i*15,500);await p.waitForTimeout(30);}
await shot(1);
for(let i=7;i<=14;i++){await t('touchMove',8+i*15,500);await p.waitForTimeout(30);}
await shot(2);
for(let i=15;i<=20;i++){await t('touchMove',8+i*15,500);await p.waitForTimeout(30);}
await shot(3);
await t('touchEnd');for(let k=0;k<8;k++){console.log(await p.evaluate(()=>{const sh=document.querySelector('[data-screen=Course] [data-ch-root] > [data-sheet]');const hs=[...document.querySelectorAll('[data-screen=Course] [data-app-head],[data-screen=Course] [data-ch-header], .dc-headfx')].map(h=>{const r=h.getBoundingClientRect();return Math.round(r.left)+'/'+Math.round(r.width)+' '+h.className+' tf='+h.style.transform+' tr='+h.style.transition.slice(0,30)+' an='+getComputedStyle(h).animationName});return 'sheet '+(sh?Math.round(sh.getBoundingClientRect().left)+' '+sh.style.transform+' '+sh.style.transition.slice(0,20):'-')+'\n   '+hs.join('\n   ')}));await p.waitForTimeout(35);}
await p.waitForTimeout(800);await shot(11);
console.log('after',await st(),errs);
await b.close();})();
