// Paste for the wallet page (SiloClipboard.kt, lib/silo/paste-text.mjs). Injected at document start by SiloClipboard.register, after
// shell.js and before any page script, with the quoted bootstrap placeholder below replaced by a private value the device minted for
// this app run (only that one quoted literal is replaced).
//
// Exactly ONE read per trusted click on a Paste control ([data-silo-paste]; a click is also what Enter or Space on a button produce).
// The click arms one read while it is being dispatched; the read consumes it; it is cleared at the end of that dispatch and on
// pagehide. Refused otherwise: no trusted click on a Paste control (an unrelated tap, a synthetic click), a second read, a subframe,
// a hidden document, or another read still open.
//
// Credential: the device registers a document only with the bootstrap, which exists nowhere but in this closure (never a global, a
// log, a URL, or anything page code can replace), so a caller without it, first or not, gets nothing. Here a random 256-bit capability
// is made and registered with it, before any page script runs; everything needed later is captured now (the port's send and listen,
// the random source, JSON.parse, timers, a hex table) and messages are built as plain strings. If that setup is incomplete (no
// bootstrap, no port), nothing is registered and Paste falls back to the system paste (hold the field). Native answers are plain
// {data} objects; a hello or read answer counts only if it echoes this script's own one-time nonce. A read that gets no answer in 5 s
// fails; navigation fails an open read. Nothing read is logged or kept here.
(()=>{const PASTE_MAX=256,PASTE_MS=5000,P=Promise,later=setTimeout,cancel=clearTimeout,parse=JSON.parse,HEX=[];for(let i=0;i<256;i++)HEX[i]=(i<16?'0':'')+i.toString(16);
 const boot='__SILO_PASTE_BOOTSTRAP__',bootOk=/^[0-9a-f]{64}$/.test(boot);
 const random=crypto.getRandomValues.bind(crypto),hexOf=bytes=>{let s='';for(let i=0;i<bytes.length;i++)s+=HEX[bytes[i]];return s;};
 const raw=globalThis.SiloClipboardNative||null,send=raw&&typeof raw.postMessage==='function'?raw.postMessage.bind(raw):null,listen=raw&&typeof raw.addEventListener==='function'?raw.addEventListener.bind(raw):null;
 try{if(raw)delete globalThis.SiloClipboardNative;}catch{/* the WebView may keep it; it is useless without the bootstrap */}
 const pasteCap=hexOf(random(new Uint8Array(32))),helloNonce=hexOf(random(new Uint8Array(16)));
 let pasteState=bootOk&&send&&listen?'pending':'closed',armed=null,pending=null,pasteSeq=0;
 const refusal=reason=>Object.assign(Error('Paste is not available here.'),{siloPaste:reason});
 const control=target=>{try{return Boolean(target&&typeof target.closest==='function'&&target.closest('[data-silo-paste]'));}catch{return false;}};
 addEventListener('click',e=>{if(e&&e.isTrusted===true&&control(e.target)){const mine={event:e};armed=mine;later(()=>{if(armed===mine)armed=null;},0);}},true);
 addEventListener('click',()=>{armed=null;},false);
 if(pasteState==='pending'){
  listen('message',e=>{const data=e&&e.data;if(typeof data!=='string'||data.length>2048)return;let m;try{m=parse(data);}catch{return;}if(!m||typeof m!=='object')return;
   // Only the answer to THIS script's hello decides; answers to anyone else's are ignored.
   if(m.op==='hello'){if(m.nonce===helloNonce&&pasteState==='pending')pasteState=m.ok===true?'ready':'closed';return;}
   const c=pending;if(!c||m.id!==c.id||m.nonce!==c.nonce)return;
   pending=null;cancel(c.timer);if(m.ok===true&&typeof m.text==='string'&&m.text.length>0&&m.text.length<=PASTE_MAX)c.resolve(m.text);else c.reject(refusal(typeof m.error==='string'?m.error:'failed'));});
  try{send(`{"op":"hello","boot":"${boot}","cap":"${pasteCap}","nonce":"${helloNonce}"}`);}catch{pasteState='closed';}
 }
 addEventListener('pagehide',()=>{armed=null;const c=pending;if(c){pending=null;cancel(c.timer);c.reject(refusal('navigation'));}});
 const read=()=>new P((resolve,reject)=>{
  // The one-shot arm is consumed first, whatever the outcome, so it can never serve a second read.
  const gesture=armed;armed=null;
  if(pasteState!=='ready'){reject(refusal('unavailable'));return;}
  if(globalThis.top!==globalThis){reject(refusal('frame'));return;}
  if(!gesture){reject(refusal('gesture'));return;}
  if(document.visibilityState!=='visible'){reject(refusal('background'));return;}
  if(pending){reject(refusal('busy'));return;}
  const id=`p${++pasteSeq}`,nonce=hexOf(random(new Uint8Array(16))),timer=later(()=>{if(pending&&pending.id===id){pending=null;reject(refusal('timeout'));}},PASTE_MS);
  pending={id,nonce,resolve,reject,timer};
  try{send(`{"op":"read","id":"${id}","cap":"${pasteCap}","nonce":"${nonce}"}`);}catch{pending=null;cancel(timer);reject(refusal('unavailable'));}});
 Object.defineProperty(globalThis,'__SILO_NATIVE_PASTE__',{value:Object.freeze({version:1,read}),writable:false,configurable:false,enumerable:false});})();
