const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,150))});
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 const under=()=>p.evaluate(()=>{const l=document.querySelector('.dc-layer[data-screen=Play]');return [l.style.transform,l.querySelector('.dc-dim').style.opacity]});
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(120);
 await p.screenshot({path:'/tmp/f22a.png'}); console.log('mid push',await under());
 await p.waitForTimeout(800); console.log('pushed',await under(), await p.evaluate(()=>DCApp.stack()));
 await p.mouse.move(6,500);await p.mouse.down();for(let i=0;i<15;i++){await p.mouse.move(6+i*12,500);await p.waitForTimeout(16);}
 console.log('dragging',await under()); await p.screenshot({path:'/tmp/f22b.png'});
 await p.mouse.up(); await p.waitForTimeout(200); console.log('after release',await under(), await p.evaluate(()=>DCApp.stack()));
 await p.waitForTimeout(800); console.log('end',await under(), await p.evaluate(()=>DCApp.stack()));
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1200);
 await p.locator('[data-screen=Course]').getByText('Sepp Maier').first().click();await p.waitForTimeout(1200);
 await p.screenshot({path:'/tmp/f22c.png'});
 await p.mouse.click(38,20);await p.waitForTimeout(900);await p.mouse.click(38,20);await p.waitForTimeout(900);
 console.log('after 2 backs',await p.evaluate(()=>DCApp.stack()));await p.screenshot({path:'/tmp/f22d.png'});
 await p.mouse.click(38,20);await p.waitForTimeout(900);console.log('after 3rd back',await p.evaluate(()=>DCApp.stack()), await under());
 console.log(errs);await b.close();})();
