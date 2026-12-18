const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,150))});
 await p.goto('http://localhost:8765/#Profile');await p.waitForTimeout(1500);
 const st=()=>p.evaluate(()=>DCApp.stack());
 await p.click('[data-screen=Profile] [aria-label="Settings"]');await p.waitForTimeout(110);
 await p.screenshot({path:'/tmp/f27a.png',clip:{x:0,y:0,width:440,height:200}});
 await p.waitForTimeout(600);console.log('pushed',await st(), await p.evaluate(()=>document.querySelectorAll('.dc-headfx').length));
 await p.mouse.move(6,500);await p.mouse.down();for(let i=0;i<14;i++){await p.mouse.move(6+i*14,500);await p.waitForTimeout(16);}
 await p.waitForTimeout(50);await p.screenshot({path:'/tmp/f27b.png',clip:{x:0,y:0,width:440,height:200}});
 console.log('swiping fx',await p.evaluate(()=>{const w=document.querySelector('.dc-headfx');return w?w.style.opacity:'none'}));
 await p.mouse.move(400,500);await p.mouse.up();await p.waitForTimeout(800);
 console.log('after swipe',await st(), await p.evaluate(()=>document.querySelectorAll('.dc-headfx').length));
 await p.click('[data-screen=Profile] [aria-label="Settings"]');await p.waitForTimeout(800);
 await p.click('[data-screen=Settings] [data-swipe-back]');await p.waitForTimeout(120);
 await p.screenshot({path:'/tmp/f27c.png',clip:{x:0,y:0,width:440,height:200}});
 await p.waitForTimeout(700);console.log('after back btn',await st(), await p.evaluate(()=>document.querySelectorAll('.dc-headfx').length), await p.evaluate(()=>[...document.querySelectorAll('[data-screen=Profile] [data-ch-header]')].map(h=>h.style.visibility)));
 console.log(errs);await b.close();})();
