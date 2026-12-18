const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Stats');await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));await p.reload();await p.waitForTimeout(1500);
 await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
 await p.locator('[data-screen=Stats]').getByText('Enter manually').first().click();await p.waitForTimeout(900);
 await p.screenshot({path:'/tmp/f34.png'});console.log('PE',await p.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>{const cs=getComputedStyle(e);if(cs.pointerEvents!=='none')return false;const r=e.getBoundingClientRect();return r.left<=200&&r.right>=200&&r.top<=600&&r.bottom>=600&&cs.backgroundColor!=='rgba(0, 0, 0, 0)'}).map(e=>e.tagName+'.'+e.className+'|'+getComputedStyle(e).backgroundColor+'|op='+getComputedStyle(e).opacity+'|z='+getComputedStyle(e).zIndex+'|'+(e.getAttribute('style')||'').slice(0,160)).join('\n')));console.log(await p.evaluate(()=>document.elementsFromPoint(200,600).slice(0,6).map(e=>e.tagName+'|'+getComputedStyle(e).backgroundColor+'|op='+getComputedStyle(e).opacity+'|'+(e.className||'')+'|'+(e.getAttribute('style')||'').slice(0,110)).join('\n')));
 console.log(await p.evaluate(()=>{const t=[...document.querySelectorAll('[data-screen=Stats] *')].find(e=>e.textContent.trim()==='Golf course');let e=t,o=[];for(let i=0;i<8&&e;i++){o.push(e.tagName+' bg='+getComputedStyle(e).backgroundColor+' '+(e.getAttribute('style')||'').slice(0,100));e=e.parentElement}return o.join('\n')}));
 await b.close();})();
