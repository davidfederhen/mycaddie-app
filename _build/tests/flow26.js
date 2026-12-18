const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const ctx=await b.newContext({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,150))});
 await p.goto('http://localhost:8765/#Stats');await p.evaluate(()=>sessionStorage.setItem('mycaddie.statsTab','activities'));await p.reload();await p.waitForTimeout(1500);
 await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
 const add=()=>p.evaluate(()=>{const e=document.querySelector('[data-add-screen]');if(!e)return 'none';const r=e.getBoundingClientRect();return Math.round(r.left)+'/'+Math.round(r.width)});
 console.log('open',await add());await p.screenshot({path:'/tmp/f26a.png'});
 await p.mouse.move(6,500);await p.mouse.down();for(let i=0;i<30;i++){await p.mouse.move(6+i*14,500);await p.waitForTimeout(16);}
 console.log('drag',await add());await p.mouse.up();
 await p.waitForTimeout(150);console.log('mid',await add());await p.waitForTimeout(600);console.log('end',await add());
 await p.screenshot({path:'/tmp/f26b.png'});console.log(errs);await b.close();})();
