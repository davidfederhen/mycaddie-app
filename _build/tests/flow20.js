const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--disable-features=OverscrollHistoryNavigation','--overscroll-history-navigation=0']});
 const ctx=await b.newContext({viewport:{width:+(process.env.VW||393),height:900},hasTouch:true,isMobile:true});
 const p=await ctx.newPage();
 await p.goto('http://localhost:8765/#Play');await p.waitForTimeout(1500);
 await p.click('[aria-label="Find a course"]');await p.waitForTimeout(700);
 await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(800);
 await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort').first().click();await p.waitForTimeout(1500);
 await p.evaluate(()=>{const ob=history.back.bind(history);history.back=function(){console.log('HB',new Error().stack.slice(0,600));return ob()};const og=history.go.bind(history);history.go=function(n){console.log('HG',n,new Error().stack.slice(0,600));return og(n)};addEventListener('popstate',()=>console.log('POP',location.href));addEventListener('pagehide',()=>console.log('HIDE'))});p.on('console',m=>console.log('C:',m.text().slice(0,700)));await p.addStyleTag({content:'html,body{overscroll-behavior:none !important}'});const c=await ctx.newCDPSession(p);
 await c.send('Emulation.setCPUThrottlingRate',{rate:+(process.argv[2]||4)});
 await p.evaluate(()=>{window.__f=[];let last=performance.now();const t0=last;const loop=(t)=>{const L=document.querySelector('[data-club-layer]');window.__f.push([Math.round(t-t0),Math.round(t-last),L?Math.round(L.getBoundingClientRect().left):'-',L?getComputedStyle(L).opacity:'-']);last=t;if(window.__f.length<400)requestAnimationFrame(loop)};requestAnimationFrame(loop);
   window.__m=[];window.__t0=t0;});
 await p.evaluate(()=>{let n=0;['pointermove','pointerup','pointercancel','gotpointercapture'].forEach(t=>document.addEventListener(t,e=>{if(n++<6)console.log('EV',t,e.target.nodeName,e.target.getAttribute&&e.target.getAttribute('aria-label'))},true))});const y=+(process.argv[4]||300); let x=6; const T=()=>p.evaluate(()=>Math.round(performance.now()-window.__t0));
 const marks=[];
 if(process.argv[3]==='m'){await p.mouse.move(x,y);await p.mouse.down();}else await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]}); marks.push(['start',await T()]);
 for(let i=0;i<25;i++){x+=12;if(process.argv[3]==='m')await p.mouse.move(x,y);else await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});await p.waitForTimeout(16);}
 marks.push(['release',await T()]);await p.screenshot({path:'/tmp/f20mid.png'});console.log('layers',await p.evaluate(()=>[...document.querySelectorAll('[data-club-layer]')].map(l=>l.getBoundingClientRect().left+'/'+l.style.transform)));console.log('url@rel',p.url());p.on('crash',()=>console.log('CRASH'));p.on('framenavigated',f=>console.log('NAV',f.url()));
 if(process.argv[3]==='m')await p.mouse.up();else await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await p.waitForTimeout(240);console.log('at240',await p.evaluate(()=>{const L=document.querySelector('[data-club-layer]');const r=L&&L.getBoundingClientRect();return r?[r.left,r.width,innerWidth]:null}));await p.screenshot({path:'/tmp/f20end.png'});await p.waitForTimeout(1200);
 const f=await p.evaluate(()=>window.__f)||[]; console.log('url',p.url(), await p.evaluate(()=>typeof window.__t0));
 console.log(marks.join(' '));
 console.log(f.filter(a=>a[0]>marks[1][1]-150&&a[0]<marks[1][1]+500).map(a=>a.join(':')).join(' '));console.log('long frames >40ms:',f.filter(a=>a[1]>40).map(a=>a.join(':')).join(' '));
 console.log(await p.evaluate(()=>DCApp.stack().map(s=>s.name||s)));
 await b.close();})();
