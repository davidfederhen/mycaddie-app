const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 14 Pro Max']});const p=await c.newPage();
p.on('pageerror',e=>console.log('ERR',e.message));
const txt=async(l)=>console.log(l,JSON.stringify(await p.evaluate(()=>document.body.innerText.slice(0,40))));
await p.goto('http://localhost:8765/');await p.evaluate(async()=>{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;});
await p.waitForTimeout(1500);console.log('caches',await p.evaluate(async()=>{const k=await caches.keys();const c=await caches.open(k[0]);return k+' '+(await c.keys()).length}));
await p.reload();await p.waitForTimeout(2500);await txt('sw reload');
// slow server via CDP throttling: offline
await c.setOffline(true);await p.reload();await p.waitForTimeout(2500);await txt('offline');
await c.setOffline(false);
const cdp=await c.newCDPSession(p);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:6000,downloadThroughput:50000,uploadThroughput:50000});
await p.reload({timeout:60000});await p.waitForTimeout(6000);await txt('slow');
await b.close();})();
