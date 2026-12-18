const { chromium } = require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const p=await b.newPage({viewport:{width:393,height:852}});
 await p.addInitScript(()=>{ class F extends EventTarget{ start(){} stop(){} abort(){} set onresult(f){this._r=f} get onresult(){return this._r} } window.webkitSpeechRecognition=F; window.SpeechRecognition=undefined; });
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8765/');await p.waitForTimeout(1200);
 const out=await p.evaluate(()=>{
   const mk=(arr)=>({results:arr.map(([t,f])=>{const a=[{transcript:t}];a.isFinal=f;return a;})});
   const r=new webkitSpeechRecognition(); const got=[]; r.onresult=(ev)=>{let t='';for(let i=0;i<ev.results.length;i++)t+=ev.results[i][0].transcript;got.push(t)};
   const nat=Object.getPrototypeOf(r); // native handler stored in _r via prototype setter
   const fire=(arr)=>r.__proto__ && F_call(arr);
   function F_call(arr){ const h=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(r))||{}, 'onresult'); }
   const native=r._r; 
   native(mk([['Hello',true],['Hello world',false]]));
   native(mk([['Hello world',true],[' and more',false]]));
   native(mk([['Second part',true]]));
   native(mk([['Hallo Welt',true],['Hallo Welt',false]]));
   return got;});
 console.log(out, errs);await b.close();})();
