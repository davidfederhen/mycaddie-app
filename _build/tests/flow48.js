// Swipe back from Course Info to search results, capturing header frames
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] input').first().fill('Mahlow');await p.waitForTimeout(900);
{const bb=await p.locator('[data-screen=Course] [data-search-list]').getByText('Mahlow Golf Club',{exact:true}).first().boundingBox();await p.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);}await p.waitForTimeout(1500);
console.log('stack',await st(),(await p.locator('[data-screen=Course]').innerText()).slice(0,80).replace(/\n/g,' | '));
await p.screenshot({path:'/tmp/m0.png',clip:{x:0,y:0,width:440,height:160}});
const cdp=await p.context().newCDPSession(p);const t=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
await t('touchStart',8,500);for(let i=1;i<=10;i++){await t('touchMove',8+i*15,500);await p.waitForTimeout(30);}
await p.screenshot({path:'/tmp/m1.png',clip:{x:0,y:0,width:440,height:160}});
for(let i=11;i<=20;i++){await t('touchMove',8+i*15,500);await p.waitForTimeout(30);}
await p.screenshot({path:'/tmp/m2.png',clip:{x:0,y:0,width:440,height:160}});
await t('touchEnd');for(let k=3;k<=14;k++){await p.screenshot({path:'/tmp/m'+k+'.png',clip:{x:0,y:0,width:440,height:300}});await p.waitForTimeout(40);}
console.log('after',await st(),(await p.locator('[data-screen=Course]').innerText()).slice(0,60).replace(/\n/g,' | '),errs);
await b.close();})();
