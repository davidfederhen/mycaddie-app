// Focus the search input, long-press a result: the input must lose focus (keyboard closes) and the sheet open
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
const inp=p.locator('[data-screen=Course] input').first(); await inp.click(); await inp.fill('Gatow');await p.waitForTimeout(900);
console.log('focused before', await p.evaluate(()=>document.activeElement&&document.activeElement.tagName));
const bb=await p.locator('[data-screen=Course] [data-search-list]').getByText('Berliner Golf Club Gatow',{exact:true}).first().boundingBox();
await p.mouse.move(bb.x+40,bb.y+bb.height/2);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(800);
console.log('focused after', await p.evaluate(()=>document.activeElement&&document.activeElement.tagName), 'sheet', /Start a Round/.test(await p.locator('body').innerText()), errs);
await b.close();})();
