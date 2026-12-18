const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Sepp Maier').first().click();await p.waitForTimeout(1200);
 await p.evaluate(()=>{window.__s=[];document.addEventListener('scroll',e=>{const t=e.target;if(t&&t.nodeType===1)window.__s.push((t.id||t.className||t.tagName)+' st='+t.scrollTop+' ov='+getComputedStyle(t).overflowY+' '+(t.getAttribute('style')||'').slice(0,60))},true)});
 await p.locator('[data-screen=Course]').getByText('Add note').first().click();await p.waitForTimeout(150);
 await p.screenshot({path:'/tmp/f35.png'});await p.waitForTimeout(600);
 console.log('active',await p.evaluate(()=>document.activeElement.tagName));console.log((await p.evaluate(()=>window.__s)).join('\n'));
 await b.close();})();
