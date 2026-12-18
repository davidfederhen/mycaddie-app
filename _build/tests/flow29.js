const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,150))});
 const st=()=>p.evaluate(()=>DCApp.stack());
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(90);
 await p.screenshot({path:'/tmp/f29a.png',clip:{x:0,y:0,width:440,height:160}});await p.waitForTimeout(700);
 console.log('course',await st(),await p.evaluate(()=>document.querySelectorAll('.dc-headfx').length));
 await p.mouse.click(38,20);await p.waitForTimeout(900);console.log('back',await st());
 await p.goto('http://localhost:8765/#Settings');await p.reload();await p.waitForTimeout(1500);
 const links=p.locator('[data-screen=Settings] a[href="Legal.dc.html"]');console.log('legal links',await links.count());
 await links.first().click();await p.waitForTimeout(800);console.log('legal',await st());await p.screenshot({path:'/tmp/f29b.png'});
 await p.click('[data-screen=Legal] [data-swipe-back]').catch(()=>p.mouse.click(38,20));await p.waitForTimeout(800);console.log('back',await st());
 console.log(errs);await b.close();})();
