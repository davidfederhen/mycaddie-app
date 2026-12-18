const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 await p.goto('http://localhost:8765/#Profile');await p.waitForTimeout(1500);
 await p.evaluate(()=>{window.__r=[];const t0=performance.now();const loop=()=>{const l=document.querySelector('.dc-layer[data-screen=Settings]');if(l){const h=l.querySelector('[data-ch-header]');const ch=l.querySelector('[data-ch-root]');window.__r.push([(()=>{let e=h,o=[];while(e&&e!==l){const cs=getComputedStyle(e);if(cs.overflow!=='visible'||cs.contain!=='none'||cs.clipPath!=='none')o.push(e.tagName+'.'+(e.className||'')+':'+cs.overflow+'/'+cs.contain+'/'+cs.clipPath);e=e.parentElement}return o.join(',')})(),Math.round(performance.now()-t0),Math.round(l.getBoundingClientRect().left),h?Math.round(h.getBoundingClientRect().left):'-',h?Math.round(h.getBoundingClientRect().width):'-',getComputedStyle(ch).overflow,getComputedStyle(l).overflow])}if(window.__r.length<30)requestAnimationFrame(loop)};requestAnimationFrame(loop)});
 await p.click('[data-screen=Profile] [aria-label="Settings"]');await p.waitForTimeout(600);
 console.log((await p.evaluate(()=>window.__r)).map(a=>a.join(':')).join(' '));
 await b.close();})();
