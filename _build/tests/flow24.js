const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true,deviceScaleFactor:2});
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Sepp Maier').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Add note').first().click();await p.waitForTimeout(900);
 await p.screenshot({path:'/tmp/f24.png',clip:{x:0,y:500,width:120,height:80}});await p.screenshot({path:'/tmp/f24full.png'});
 console.log('DIM',await p.evaluate(()=>[...document.querySelectorAll('[data-screen=Course] span[aria-hidden]')].filter(e=>(e.getAttribute('style')||'').includes('0.55')).map(e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return Math.round(r.top)+'/'+Math.round(r.height)+' op='+cs.opacity+' anim='+cs.animationName+' z='+cs.zIndex+' pos='+cs.position}).join(' ; ')));console.log('PT',await p.evaluate(()=>{const sh=[...document.querySelectorAll('[data-screen=Course] *')].find(e=>getComputedStyle(e).borderTopLeftRadius==='28px'&&e.offsetHeight>200&&e.offsetHeight<700);if(!sh)return 'none';const r=sh.getBoundingClientRect();return Math.round(r.top)+' '+Math.round(r.height)+'\n'+document.elementsFromPoint(3,r.top+3).slice(0,6).map(e=>e.tagName+'|'+getComputedStyle(e).backgroundColor+'|'+(e.getAttribute('style')||'').slice(0,120)).join('\n')}));console.log(await p.evaluate(()=>{const t=[...document.querySelectorAll('[data-screen=Course] *')].find(e=>e.textContent.trim()==='New note');let e=t;const out=[];while(e&&out.length<8){const cs=getComputedStyle(e);const r=e.getBoundingClientRect();out.push(e.tagName+' r='+cs.borderRadius+' x='+Math.round(r.left)+' w='+Math.round(r.width)+' ov='+cs.overflow);e=e.parentElement;}return out.join('\n')}));
 await b.close();})();
