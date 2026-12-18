const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,150))});
 await p.goto('http://localhost:8765/#Profile');await p.waitForTimeout(1500);
 const st=()=>p.evaluate(()=>DCApp.stack());
 await p.locator('[data-screen=Profile]').getByText('My Bags').first().click();await p.waitForTimeout(600);
 await p.screenshot({path:'/tmp/f25a.png'});
 const rows=p.locator('[data-screen=Profile] a[href*="EditBag"]'); console.log('bag links',await rows.count());
 await rows.first().click();await p.waitForTimeout(1000);console.log('after bag',await st());
 await p.locator('[data-screen=EditBag] a[href="EditBag.dc.html"]').first().click();await p.waitForTimeout(1000);
 console.log('after edit clubs',await st());await p.screenshot({path:'/tmp/f25b.png'});
 await p.mouse.click(38,20);await p.waitForTimeout(900);console.log('after back',await st());await p.screenshot({path:'/tmp/f25c.png'});
 await p.mouse.click(38,20);await p.waitForTimeout(900);console.log('after back2',await st());
 console.log(errs);await b.close();})();
