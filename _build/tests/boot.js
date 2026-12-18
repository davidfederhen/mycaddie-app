const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 14 Pro Max']});const p=await c.newPage();
p.on('console',m=>console.log('C',m.type(),m.text()));p.on('pageerror',e=>console.log('ERR',e.message));
p.on('requestfailed',r=>console.log('FAIL',r.url()));
await p.goto('http://localhost:8765/');await p.waitForTimeout(3000);
console.log(await p.evaluate(()=>document.body.innerText.slice(0,200)));
await p.reload();await p.waitForTimeout(3000);console.log('after reload:',await p.evaluate(()=>document.body.innerText.slice(0,100)));
await b.close();})();
