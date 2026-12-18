// Start a Round sheet from Find a Course (Course board, stack 2): touch-drag the tee strip sideways, from the middle and from the left edge
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] input').first().fill('Wannsee');await p.waitForTimeout(900);
const bb=await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin-Wannsee Golf & Country Club',{exact:true}).first().boundingBox();
await p.mouse.move(bb.x+40,bb.y+bb.height/2);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(900);
const info=await p.evaluate(()=>{const els=[...document.querySelectorAll('[data-screen=Course] *')].filter(e=>{const cs=getComputedStyle(e);return cs.overflowX==='auto'||cs.overflowX==='scroll'}).filter(e=>e.scrollWidth>e.clientWidth+5);return els.map(e=>{const r=e.getBoundingClientRect();return {y:Math.round(r.top+r.height/2),x:Math.round(r.left),w:Math.round(r.width),sw:e.scrollWidth,txt:e.innerText.slice(0,40).replace(/\n/g,' ')}})});
console.log('stack',await st(),'scrollers',JSON.stringify(info));
await p.screenshot({path:'/tmp/qs.png'});
const s=info.find(i=>i.y>400); if(!s){console.log('no strip');await b.close();return;}
const cdp=await p.context().newCDPSession(p);const t=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
const sl=()=>p.evaluate((y)=>{const e=[...document.querySelectorAll('[data-screen=Course] *')].find(e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return (cs.overflowX==='auto'||cs.overflowX==='scroll')&&e.scrollWidth>e.clientWidth+5&&Math.abs(r.top+r.height/2-y)<3});return e?e.scrollLeft:-1},s.y);
// middle: drag left (scroll right)
await t('touchStart',300,s.y);for(let i=1;i<=10;i++){await t('touchMove',300-i*20,s.y);await p.waitForTimeout(20);}await t('touchEnd');await p.waitForTimeout(700);
console.log('after middle drag left: scrollLeft',await sl(),'stack',await st());
// left edge: drag right (scroll back)
await t('touchStart',8,s.y);for(let i=1;i<=12;i++){await t('touchMove',8+i*20,s.y);await p.waitForTimeout(20);}await t('touchEnd');await p.waitForTimeout(900);
console.log('after edge drag right: scrollLeft',await sl(),'stack',await st(),'sheet open',/Tee off/.test(await p.locator('body').innerText()),errs);
await b.close();})();
