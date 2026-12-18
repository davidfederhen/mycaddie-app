const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 for (const [w,h] of [[440,956],[390,844]]){
 const p=await b.newPage({viewport:{width:w,height:h},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Sepp Maier').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Add note').first().click();await p.waitForTimeout(900);
 await p.screenshot({path:`/tmp/f23note${w}.png`});
 await p.mouse.click(w/2,40);await p.waitForTimeout(900);
 await p.locator('[data-screen=Course]').getByText('Show scorecard').first().click({force:true});await p.waitForTimeout(600);
 await p.locator('[data-screen=Course] [data-ch-scroll="course"] >> text=348m').first().click().catch(e=>console.log('hole click fail'));await p.waitForTimeout(900);
 await p.screenshot({path:`/tmp/f23hole${w}.png`});
 await p.close();}
 await b.close();})();
