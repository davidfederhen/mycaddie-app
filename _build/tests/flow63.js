// flow63 (design 11, 2026-12-18): round length set at the start. Add a Past Round on the 3-hole Pankow course shows "Holes played"
// (3/6/9/18, 3 preselected); picking 9 creates a 9-hole round; My Round then says "0/9 holes recorded", one scorecard block of 9 + Tot,
// the hole strip wraps at 9, AGS note says it needs 18 holes. An 18-hole course shows no Holes row. PASS/FAIL.
const { chromium } = require('playwright');
(async()=>{const PORT=process.argv[2]||8765;const b=await chromium.launch();const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));let f=0;const ok=(n,c,i)=>{if(!c)f++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+JSON.stringify(i)))};
const S='[data-screen=Stats]';
await p.goto(`http://localhost:${PORT}/#Stats`);await p.evaluate(()=>{sessionStorage.setItem('mycaddie.statsTab','activities');localStorage.setItem('mycaddie.data',JSON.stringify({profile:{hcp:'18.0'},rounds:[],bags:[]}));});await p.reload();await p.waitForTimeout(1500);
const pick=async(q,club,course)=>{await p.locator(S).getByText('Choose a course',{exact:true}).first().click();await p.waitForTimeout(900);
  const inp=p.locator(S+' input[type=search], '+S+' input[placeholder*="earch"]').first();await inp.fill(q);await p.waitForTimeout(900);
  await p.locator(S).getByText(club).first().click();await p.waitForTimeout(900);
  await p.locator(S).getByText(course,{exact:true}).first().click();await p.waitForTimeout(900);};
await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
await p.locator(S).getByText('Enter manually').first().click();await p.waitForTimeout(900);
await pick('Pankow','Berlin Pankow Golf Resort','3 holes');
const sel=p.locator(S+' select').filter({has:p.locator('option',{hasText:'9 holes'})}).first();
ok('Holes played row on a 3-hole course',await sel.count()===1,{});
const opts=await sel.evaluate(e=>[...e.options].map(o=>o.textContent+(o.selected?'*':'')));
ok('options 3-18 in threes, 3 preselected',JSON.stringify(opts)==='["3 holes*","6 holes","9 holes","12 holes","15 holes","18 holes"]',opts);
await sel.selectOption('9');await p.waitForTimeout(400);
await p.screenshot({path:'/tmp/add.png'});
await p.locator(S).getByText('Continue to scorecard').first().click();
await p.waitForTimeout(1800);
const r=await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('mycaddie.data'));const x=(d.rounds||[])[0];return x?{n:x.holes.length,par:x.par,cid:x.courseId}:null});
ok('round created with 9 holes, par 27',r&&r.n===9&&r.par===27,r);
const R='[data-screen=RoundRecord]';
await p.waitForTimeout(800);
const txt=await p.locator(R).innerText().catch(()=>'' );
ok('My Round says 0/9 holes recorded',/0\/9 holes recorded/.test(txt),txt.slice(0,300));
const nines=await p.evaluate(()=>[...document.querySelectorAll('[data-screen=RoundRecord] [role=group][aria-label]')].map(e=>e.getAttribute('aria-label')));
ok('one scorecard block "9 holes"',nines.includes('9 holes')&&!nines.includes('Front nine'),nines);
ok('AGS note: needs an 18-hole round',/need an 18-hole round/.test(txt),{});
await p.screenshot({path:'/tmp/rr.png',fullPage:false});
// open hole 9, then next: wraps to hole 1
await p.locator(R+' button[aria-label^="Hole 9, par"]').first().click();await p.waitForTimeout(900);
const chips=await p.evaluate(()=>[...document.querySelectorAll('[data-screen=RoundRecord] [aria-label^="Go to hole"], [data-screen=RoundRecord] [aria-label$=", current"]')].map(e=>e.getAttribute('aria-label')));
ok('hole strip wraps at 9',chips.some(a=>/Go to hole 1$/.test(a))&&!chips.some(a=>/hole 1[0-8]/.test(a)),chips);
// 18-hole course: no Holes row
await p.goto(`http://localhost:${PORT}/#Stats`);await p.reload();await p.waitForTimeout(1500);
await p.click('[aria-label="Add a past round"]');await p.waitForTimeout(900);
await p.locator(S).getByText('Enter manually').first().click();await p.waitForTimeout(900);
await pick('Wannsee','Golf & Country Club','18 holes');
ok('no Holes row on an 18-hole course',await p.locator(S).getByText('Holes played',{exact:true}).count()===0,{});
ok('no errors',errs.length===0,errs);console.log(f?'FAILED':'ALL PASSED');await b.close();process.exit(f?1:0);})();
