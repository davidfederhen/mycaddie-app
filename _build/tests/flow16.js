const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/');await p.waitForTimeout(1500);
 await p.evaluate(()=>localStorage.setItem('mycaddie.debug','1'));await p.reload();await p.waitForTimeout(1500);
 console.log(await p.evaluate(async()=>{const r=new webkitSpeechRecognition();let ended=0;r.onend=()=>ended++;r.stop();await new Promise(s=>setTimeout(s,1500));return ['ended',ended, document.getElementById('dcdbg').innerText.split('\n').slice(4,7).join(' | ')]}));
 console.log(errs);await b.close();})();
