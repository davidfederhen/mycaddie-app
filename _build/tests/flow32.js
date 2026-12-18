const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Stats');await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));await p.reload();await p.waitForTimeout(1500);
 await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
 console.log(await p.evaluate(()=>{const t=[...document.querySelectorAll('[data-screen=Stats] [data-add-screen] *')].find(e=>e.textContent.trim()==='Scan scorecard');let e=t,o=[];while(e&&!e.hasAttribute('data-add-screen')){const r=e.getBoundingClientRect();o.push(e.tagName+' top='+Math.round(r.top)+' h='+Math.round(r.height)+' bg='+getComputedStyle(e).backgroundColor+' '+(e.getAttribute('style')||'').slice(0,90));e=e.parentElement}const r=e.getBoundingClientRect();o.push('ADD top='+Math.round(r.top)+' h='+Math.round(r.height));return o.join('\n')}));
 await b.close();})();
