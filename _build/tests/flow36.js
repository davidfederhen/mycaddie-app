const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,150))});
const st=()=>p.evaluate(()=>DCApp.stack().map(s=>s.name||s));
await p.goto('http://localhost:8765/#Settings');await p.waitForTimeout(800);
await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click();await p.waitForTimeout(500);
const atc=p.locator('[data-screen=Settings]').getByText(/At my course/i).first(); console.log('at my course btn',await atc.count()); if(await atc.count()){await atc.click();await p.waitForTimeout(500);}
await p.goto('http://localhost:8765/#Play');await p.reload();await p.waitForTimeout(1500);
const txt=(await p.locator('[data-screen=Play]').innerText()).replace(/\n/g,' | ');console.log('PLAY:',txt.slice(0,400));
await p.screenshot({path:'/tmp/n1.png'});
// long press first course row link
await p.locator('[data-screen=Play]').getByText('Played',{exact:true}).first().click();await p.waitForTimeout(700);
const row=p.locator('[data-screen=Play] [data-swipe-row]').first(); const bx=await row.boundingBox({timeout:5000}).catch(()=>null); console.log('row',JSON.stringify(bx));
if(bx){await p.mouse.move(bx.x+150,bx.y+bx.height/2);await p.mouse.down();await p.waitForTimeout(800);await p.mouse.up();await p.waitForTimeout(800);
console.log('after longpress',await st(), ((await p.locator('body').innerText()).match(/Start a Round[^|]{0,200}/)||['no sheet'])[0].replace(/\n/g,' | '));
await p.screenshot({path:'/tmp/n2.png'});}
// toast vs dialog: data-toast elements visible?
console.log('toasts',await p.locator('[data-toast]').count());
// Course Info club link
await p.keyboard.press('Escape'); await p.goto('http://localhost:8765/#Play');await p.reload();await p.waitForTimeout(1200);
await p.click('[aria-label="Find a course"]');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] input').first().fill('Seddiner');await p.waitForTimeout(800);
await p.locator('[data-screen=Course] [data-search-list]').getByText(/Seddiner/).first().click();await p.waitForTimeout(1200);
console.log('club',await st(),(await p.locator('[data-screen=Course]').innerText()).slice(0,100).replace(/\n/g,' | '));
await p.screenshot({path:'/tmp/n3.png'});
console.log('errs',errs);await b.close();})();
