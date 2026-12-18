const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--disable-features=OverscrollHistoryNavigation','--overscroll-history-navigation=0']});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,150))});
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto(`http://localhost:${PORT}/#Settings`);await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(500);
await p.goto(`http://localhost:${PORT}/#Main`);await p.reload();await p.waitForTimeout(1500);
await p.locator('[data-screen=Main] [aria-label$="Open round"]').first().click();await p.waitForTimeout(1000);
console.log('opened',await st());
// back arrow
const back=p.locator('[data-screen=RoundRecord] [data-swipe-back]').first(); console.log('back btns',await back.count());
// edge swipe (mouse)
await p.mouse.move(6,600);await p.mouse.down();for(let i=0;i<20;i++){await p.mouse.move(6+i*20,600);await p.waitForTimeout(16);}await p.mouse.up();await p.waitForTimeout(1000);
console.log('after swipe',await st());
// touch swipe via CDP
if((await st()).length<2){await p.locator('[data-screen=Main] [aria-label$="Open round"]').first().click();await p.waitForTimeout(1000);}
await p.evaluate(()=>{window.__ev=[];['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchend','touchcancel','click'].forEach(t=>window.addEventListener(t,e=>{if(window.__ev.length<40)window.__ev.push(t+':'+(e.clientX|0)+':'+(e.isTrusted?'T':'s'))},true))});
const cdp=await p.context().newCDPSession(p);
const t=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
await t('touchStart',8,600);for(let i=1;i<=20;i++){await t('touchMove',8+i*20,600);await p.waitForTimeout(16);}await t('touchEnd');for(let k=0;k<8;k++){await p.waitForTimeout(150);console.log(' t+'+(k*150),await st());}
console.log('after touch swipe',await st(), await p.evaluate(()=>window.__ev.join(' ')));
if((await st()).length>=2){await back.click().catch(e=>console.log('noclick'));await p.waitForTimeout(1000);console.log('after back btn',await st());}
console.log('errs',errs);await b.close();})();
