// flow65 (app thread 11, 2026-12-18): Start a Round on 9-hole Pankow Fliess, index 3.1, Yellow: Holes 9/18 only; CHcp 1 for 9 holes (half index), 3 for 18 (rating doubled). David saw -27 before.
// flow64 (design 11): Start a Round sheet on a short course shows a Holes row (one loop preselected); Tee off keeps the pick in mycaddie.nextRound.holes
const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(i)))};
await p.goto(`http://localhost:${PORT}/#Play`);await p.evaluate(()=>localStorage.setItem('mycaddie.data',JSON.stringify({profile:{hcp:'3.1'},rounds:[],bags:[]})));await p.reload();await p.waitForTimeout(1500);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(900);
const bb=await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort',{exact:true}).first().boundingBox();
await p.mouse.move(bb.x+40,bb.y+bb.height/2);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(900);
const C='[data-screen=Course]';console.log(JSON.stringify((await p.locator(C+' [role=dialog]').last().innerText()).slice(0,500)));
await p.locator(C).getByText('Fliess',{exact:true}).first().click();await p.waitForTimeout(700);
console.log('AFTER',JSON.stringify((await p.locator(C+' [role=dialog]').last().innerText()).slice(0,300)));const sel=p.locator(C+' select[aria-label=Holes]');
ok('Holes row on the 3-hole course',await sel.count()===1,{});
const opts=await sel.evaluate(e=>[...e.options].map(o=>o.textContent+(o.selected?'*':'')));ok('Fliess options 9/18',JSON.stringify(opts)==='["9 holes*","18 holes"]',opts);
const tx=async()=>(await p.locator(C).innerText()).match(/CHcp\s*[-+]?\d+/g);
console.log('9 holes', await tx()); await sel.selectOption('18');await p.waitForTimeout(400); console.log('18 holes', await tx());
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
