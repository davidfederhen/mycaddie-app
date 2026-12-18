// flow64 (design 11): Start a Round sheet on a short course shows a Holes row (one loop preselected); Tee off keeps the pick in mycaddie.nextRound.holes
const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(i)))};
await p.goto(`http://localhost:${PORT}/#Play`);await p.evaluate(()=>localStorage.setItem('mycaddie.data',JSON.stringify({profile:{hcp:'18.0'},rounds:[],bags:[]})));await p.reload();await p.waitForTimeout(1500);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] input').first().fill('Pankow');await p.waitForTimeout(900);
const bb=await p.locator('[data-screen=Course] [data-search-list]').getByText('Berlin Pankow Golf Resort',{exact:true}).first().boundingBox();
await p.mouse.move(bb.x+40,bb.y+bb.height/2);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(900);
const C='[data-screen=Course]';
await p.locator(C).getByText('3 holes',{exact:true}).first().click();await p.waitForTimeout(700);
const sel=p.locator(C+' select[aria-label=Holes]');
ok('Holes row on the 3-hole course',await sel.count()===1,{});
const opts=await sel.evaluate(e=>[...e.options].map(o=>o.textContent+(o.selected?'*':'')));ok("3 preselected of 3/6/9/12/15/18",JSON.stringify(opts)===`["3 holes*","6 holes","9 holes","12 holes","15 holes","18 holes"]`,opts);
await sel.selectOption('6');await p.waitForTimeout(400);await p.screenshot({path:'/tmp/qs.png'});
await p.locator(C).getByText('Tee off',{exact:true}).first().click();await p.waitForTimeout(800);
const nr=await p.evaluate(()=>JSON.parse(localStorage.getItem('mycaddie.nextRound')||'null'));ok('nextRound.holes = 6',nr&&nr.holes===6,nr);
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
