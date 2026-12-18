// My Round: add 2 photos, strip appears, a sideways drag in the strip scrolls it and doesn't swipe back (replaces flow41's setup)
const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(`http://localhost:${PORT}/#Settings`);await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(400);
await p.goto(`http://localhost:${PORT}/#Main`);await p.reload();await p.waitForTimeout(1500);
await p.locator('[data-screen=Main] [aria-label$="Open round"]').first().click();await p.waitForTimeout(1000);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
await p.locator('[data-screen=RoundRecord] section[aria-label=Photos] input[type=file]').first().setInputFiles([{name:'a.png',mimeType:'image/png',buffer:png},{name:'b.png',mimeType:'image/png',buffer:png},{name:'c.png',mimeType:'image/png',buffer:png}]);await p.waitForTimeout(1500);
const info=()=>p.evaluate(()=>{const s=document.querySelector('[data-screen=RoundRecord] .rrstrip');if(!s)return 'no strip';const r=s.getBoundingClientRect();return {tiles:s.querySelectorAll('img').length,sl:Math.round(s.scrollLeft),sw:s.scrollWidth,top:Math.round(r.top),h:Math.round(r.height)}});
let I=await info();console.log('after add',I);
if(typeof I==='object'){await p.evaluate(()=>document.querySelector('[data-screen=RoundRecord] .rrstrip').scrollIntoView({block:'center'}));await p.waitForTimeout(400);I=await info();const y=I.top+I.h/2;
const cdp=await p.context().newCDPSession(p);const t=async(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
await t('touchStart',400);console.log('hit',await p.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y);return e.tagName+' '+(e.closest('.rrstrip')?'in strip':'NOT in strip')+' '+(e.getAttribute('style')||'').slice(0,80)},[300,y]));for(let i=1;i<=14;i++){await t('touchMove',400-i*25);await p.waitForTimeout(16);}await t('touchEnd');await p.waitForTimeout(800);
console.log('after drag',await info(),await p.evaluate(()=>DCApp.stack().map(s=>s.name||s)));}
console.log('errs',errs);await b.close();})();
