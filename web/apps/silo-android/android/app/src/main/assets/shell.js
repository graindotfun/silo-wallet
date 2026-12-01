// Runs before the wallet page. Two things a WebView lacks and the wallet uses: saving a generated file (encrypted
// backups) and the system share sheet. Both hand bytes or text to the system UI only; nothing is sent to a server.
(()=>{
 const post=m=>globalThis.SiloAndroid.postMessage(JSON.stringify(m));
 const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(s);};
 // The page's CSP does not let it fetch blob: URLs, so the blobs the page makes are remembered here and read directly.
 const blobs=new Map(),create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
 URL.createObjectURL=o=>{const u=create(o);if(o instanceof Blob)blobs.set(u,o);return u;};
 URL.revokeObjectURL=u=>{setTimeout(()=>blobs.delete(u),5000);revoke(u);};
 // ---- BEGIN silo-save-ack (SiloFileSave.kt) ----
 // One save at a time (a second one is answered 'busy' before anything is read). One save = one operation id. The file goes in 512 KiB
 // slices of the Blob, each read, hashed (SubtleCrypto SHA-256) and sent only after the native side acknowledged the previous one, so
 // the page never holds a second whole copy and a large Monero backup never becomes one huge message. It settles only on the native
 // answer: {status:'saved'} (written AND read back identical) or 'cancelled', 'busy', 'failed' with a reason. The page hears it as the
 // promise of __SILO_NATIVE_SAVE__.save(url, name) and as a 'silo-native-save' event {id, name, status, reason}; a save that ended
 // while no page was open (the app restarted) is announced once to the next page with recovered: true.
 const SAVE_CHUNK=512*1024,SAVE_MAX=256*1024*1024,SAVE_ACK_MS=30000,waits=new Map();let saveSeq=0,bound=false,saving=false;
 const announce=detail=>{try{dispatchEvent(new CustomEvent('silo-native-save',{detail}));}catch{}};
 const bind=()=>{const port=globalThis.SiloAndroid;if(bound||!port)return;bound=true;port.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data);}catch{return;}if(!m||typeof m.id!=='string')return;
  const key=m.method==='save-ack'?`${m.id}:ack:${m.index}`:m.method==='save-result'?`${m.id}:result`:null;const done=key&&waits.get(key);if(done){waits.delete(key);done(m);}
  else if(m.method==='save-result')announce({id:m.id,name:'',status:m.status==='saved'?'saved':'failed',reason:typeof m.reason==='string'?m.reason:'interrupted',recovered:true});});
  try{port.postMessage(JSON.stringify({method:'save-hello'}));}catch{}};
 addEventListener('DOMContentLoaded',()=>bind());
 const wait=(key,ms)=>new Promise(resolve=>{waits.set(key,resolve);if(ms)setTimeout(()=>{if(waits.get(key)===resolve){waits.delete(key);resolve({method:'save-result',status:'failed',reason:'timeout'});}},ms);});
 const hex=buffer=>Array.from(new Uint8Array(buffer),x=>x.toString(16).padStart(2,'0')).join('');
 const saveBlob=async(blob,name)=>{
  if(saving)return {status:'busy',reason:'busy'};
  saving=true;const id=`s${Date.now().toString(36)}-${++saveSeq}`;let outcome;
  try{
   if(!(blob instanceof Blob)||!blob.size)outcome={status:'failed',reason:'empty'};
   else if(blob.size>SAVE_MAX)outcome={status:'failed',reason:'too-large'};
   else{
    bind();const chunks=Math.ceil(blob.size/SAVE_CHUNK),result=wait(`${id}:result`);
    let ack=wait(`${id}:ack:-1`,SAVE_ACK_MS);
    post({method:'save-begin',id,name,type:blob.type||'application/octet-stream',size:blob.size,chunks});
    for(let index=0;index<=chunks&&!outcome;index++){
     const answer=await Promise.race([ack,result]);if(answer.method==='save-result'){outcome=answer;break;}
     if(index===chunks){post({method:'save-end',id});outcome=await result;break;}
     ack=wait(`${id}:ack:${index}`,SAVE_ACK_MS);
     const slice=await blob.slice(index*SAVE_CHUNK,(index+1)*SAVE_CHUNK).arrayBuffer();
     post({method:'save-chunk',id,index,sha256:hex(await crypto.subtle.digest('SHA-256',slice)),data:b64(new Uint8Array(slice))});
    }
   }
  }catch{outcome={status:'failed',reason:'page'};}
  finally{for(const key of [...waits.keys()])if(key.startsWith(`${id}:`))waits.delete(key);saving=false;}
  const status=['saved','cancelled','busy'].includes(outcome&&outcome.status)?outcome.status:'failed',reason=typeof outcome?.reason==='string'?outcome.reason:status;
  announce({id,name,status,reason});
  return {status,reason};};
 const save=a=>saveBlob(blobs.get(a.href),a.download||'silo-file');
 Object.defineProperty(globalThis,'__SILO_NATIVE_SAVE__',{value:Object.freeze({version:1,save:(url,name)=>saveBlob(blobs.get(url),typeof name==='string'&&name?name:'silo-file')}),writable:false,configurable:false,enumerable:false});
 // ---- END silo-save-ack ----
 const generated=a=>a instanceof HTMLAnchorElement&&a.hasAttribute('download')&&/^blob:/.test(a.href)&&a.getAttribute('data-silo-native-save')!=='page';   // silo-save-ack: page-handled links are left to the page
 const click=HTMLAnchorElement.prototype.click;
 HTMLAnchorElement.prototype.click=function(){if(generated(this)){void save(this);return;}return click.call(this);};
 document.addEventListener('click',e=>{const a=e.target&&e.target.closest?e.target.closest('a'):null;if(generated(a)){e.preventDefault();e.stopPropagation();void save(a);}},true);
 if(typeof navigator.share!=='function')Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{post({method:'share',text:[d&&d.title,d&&d.text,d&&d.url].filter(Boolean).join('\n')});}});
 globalThis.__SILO_ANDROID__=__SILO_INFO__;
 // ---- BEGIN silo-vault-wrap (SiloVaultWrap.kt, lib/silo/native-vault-wrap.mjs, docs/silo-android/VAULT_WRAP.md) ----
 // Device keystore wrapping for records that are already sealed with the passphrase. Calls are answered by id; a call that gets no
 // answer in 60 s fails, and a late answer is ignored, so the page never stores something the device did not confirm.
 // Two transports for the same operations: text (base64 in JSON, every WebView) and binary (raw bytes in one versioned frame each way,
 // only where the WebView supports array buffer messages: __SILO_VAULT_TRANSPORT__.binary, set by SiloVaultWrap.register). The frame
 // layout is documented in SiloVaultWrap.kt (VaultFrame). One binary frame in flight across all callers, waited for before the frame is
 // even allocated; a malformed answer or a timeout fails the call (no retry, no switch to text). Navigation drops every late answer.
 {const calls=new Map();let seq=0,ready=false;const timing=[],clock=()=>globalThis.performance?.now?.()??Date.now();
  // Non-secret timing of the last 64 calls (op, transport, sizes, round trip and the native stages in ms), for measuring on a device. No names or data.
  Object.defineProperty(globalThis,'__SILO_NATIVE_VAULT_TIMING__',{value:()=>timing.slice(),writable:false,configurable:false,enumerable:false});
  const note=entry=>{timing.push(entry);if(timing.length>64)timing.shift();};
  const refuse=reason=>Object.assign(Error(reason==='timeout'?'Device storage protection did not answer.':'Device storage protection failed.'),{siloNativeWrap:reason});
  const FRAME=1,OPS={wrap:1,unwrap:2},STATUS=['ok','invalid','tampered','failed','busy'],REQ_HEAD=28,RES_HEAD=47,MAX_PLAIN=4*1024*1024,OVERHEAD=29,NAME=/^[\x21-\x7e]{1,256}$/;
  let token=crypto.getRandomValues(new Uint8Array(16)),slot=Promise.resolve(),pending=null;
  const onBinary=buffer=>{const c=pending,r=new Uint8Array(buffer);
   // A late answer (an earlier call timed out, or the page navigated since) correlates with nothing and is dropped.
   // The device's explicit "busy" (another document's frame still holds its admission): 47 bytes, status 4, no id or token, sent at
   // once without reading the frame. This document has at most one frame out, so it is that one's answer: retryable, not a failure
   // of the record.
   if(c&&r.length===RES_HEAD&&r[0]===FRAME&&r[1]===0&&r[2]===4&&r.subarray(3,23).every(x=>x===0)){pending=null;clearTimeout(c.timer);note({op:c.name,transport:'binary',in:c.size,out:0,ok:false,rt:Math.round(clock()-c.at),queue:0,parse:0,decode:0,cipher:0,encode:0});c.reject(refuse('busy'));return;}
   if(!c||r.length<23||new DataView(buffer).getUint32(19)!==c.id)return;
   pending=null;clearTimeout(c.timer);const v=new DataView(buffer);let failure=null;
   if(r.length<RES_HEAD||r[0]!==FRAME||r[1]!==c.op||r.subarray(3,19).some((x,i)=>x!==c.token[i])||v.getUint32(43)!==r.length-RES_HEAD)failure='malformed';
   else if(r[2]!==0)failure=STATUS[r[2]]||'failed';
   else if(r.length-RES_HEAD!==c.expect)failure='malformed';
   const t=r.length>=RES_HEAD?[23,27,31,35,39].map(at=>v.getUint32(at)):[0,0,0,0,0];
   note({op:c.name,transport:'binary',in:c.size,out:failure?0:r.length-RES_HEAD,ok:!failure,rt:Math.round(clock()-c.at),queue:t[0],parse:t[1],decode:t[2],cipher:t[3],encode:t[4]});
   if(failure)c.reject(refuse(failure));else c.resolve(r.subarray(RES_HEAD));};
  const port=()=>{const p=globalThis.SiloVaultNative;if(!p)throw Error('Device storage protection is not available.');if(!ready){ready=true;p.addEventListener('message',e=>{if(e.data instanceof ArrayBuffer){onBinary(e.data);return;}let m;try{m=JSON.parse(e.data);}catch{return;}const c=m&&calls.get(m.id);if(!c)return;calls.delete(m.id);clearTimeout(c.timer);{const t=m.t&&typeof m.t==='object'?m.t:{};note({op:c.op,transport:'text',in:c.size,out:typeof m.data==='string'?m.data.length:0,ok:m.ok===true,rt:Math.round(clock()-c.at),queue:+t.queue||0,parse:+t.parse||0,decode:+t.decode||0,cipher:+t.cipher||0,encode:+t.encode||0});}if(m.ok===true&&typeof m.data==='string')c.resolve(m.data);else c.reject(Object.assign(Error('Device storage protection failed.'),{siloNativeWrap:typeof m.error==='string'?m.error:'failed'}));});}return p;};
  const call=(op,name,data)=>new Promise((resolve,reject)=>{if(typeof name!=='string'||typeof data!=='string'){reject(Error('Device storage protection refused this record.'));return;}
   const id=++seq,timer=setTimeout(()=>{calls.delete(id);reject(Object.assign(Error('Device storage protection did not answer.'),{siloNativeWrap:'timeout'}));},60000);
   calls.set(id,{resolve,reject,timer,op,size:data.length,at:clock()});try{port().postMessage(JSON.stringify({id,op,name,data}));}catch(error){calls.delete(id);clearTimeout(timer);reject(error);}});
  // The document token is taken when the call is made (enqueued), not when its turn comes: a call made before a navigation fails
  // as 'navigation' before anything is allocated or sent, even if it was still waiting behind another call.
  const binaryCall=(name,op,bytes)=>{const enqueued=token;const run=()=>new Promise((resolve,reject)=>{
    if(enqueued!==token){reject(refuse('navigation'));return;}
    // Checked before anything is allocated: the name, the exact input size, the cap.
    if(typeof name!=='string'||!NAME.test(name)||!(bytes instanceof Uint8Array)){reject(refuse('invalid'));return;}
    if(transport()!=='binary'){reject(refuse('unsupported'));return;}
    if(op===OPS.wrap?(bytes.length<1||bytes.length>MAX_PLAIN):(bytes.length<=OVERHEAD||bytes.length>MAX_PLAIN+OVERHEAD)){reject(refuse('invalid'));return;}
    let p;try{p=port();}catch(error){reject(error);return;}
    // A fresh buffer of exactly the frame: the input VIEW's bytes are copied in, never the backing buffer of a larger record.
    const id=seq=(seq+1)>>>0,frame=new Uint8Array(REQ_HEAD+name.length+bytes.length),v=new DataView(frame.buffer);
    frame[0]=FRAME;frame[1]=op;frame.set(enqueued,2);v.setUint32(18,id);v.setUint16(22,name.length);for(let i=0;i<name.length;i++)frame[24+i]=name.charCodeAt(i);
    v.setUint32(24+name.length,bytes.length);frame.set(bytes,REQ_HEAD+name.length);
    const timer=setTimeout(()=>{if(pending&&pending.id===id){pending=null;reject(refuse('timeout'));}},60000);
    pending={id,op,name:op===OPS.wrap?'wrap':'unwrap',token:enqueued,expect:op===OPS.wrap?bytes.length+OVERHEAD:bytes.length-OVERHEAD,size:bytes.length,resolve,reject,timer,at:clock()};
    try{p.postMessage(frame.buffer);}catch(error){pending=null;clearTimeout(timer);reject(refuse('failed'));}});
   const next=slot.then(run,run);slot=next.then(()=>{},()=>{});return next;};
  // Navigation: every open call fails now, and the document token changes, so an answer that arrives later matches nothing.
  addEventListener('pagehide',()=>{token=crypto.getRandomValues(new Uint8Array(16));
   if(pending){const c=pending;pending=null;clearTimeout(c.timer);c.reject(refuse('navigation'));}
   for(const [id,c] of [...calls]){calls.delete(id);clearTimeout(c.timer);c.reject(refuse('navigation'));}});
  // 'binary' when the WebView supports it, else 'text'. Debug builds only: a switch to force one, for on-device benchmarks; it also
  // reads localStorage 'silo-debug-vault-transport' ('text' | 'binary'), so it holds across a reload.
  const advertised=()=>{const t=globalThis.__SILO_VAULT_TRANSPORT__;return t&&t.version===1?t:null;};
  const transport=()=>{const t=advertised();if(t&&t.debug===true){try{const forced=globalThis.localStorage?.getItem('silo-debug-vault-transport');if(forced==='text'||forced==='binary')return forced;}catch{}}return t&&t.binary===true?'binary':'text';};
  Object.defineProperty(globalThis,'__SILO_NATIVE_VAULT_TRANSPORT__',{value:mode=>{if(mode!==undefined){const t=advertised();if(!t||t.debug!==true)throw Error('Only in debug builds.');if(!['text','binary','auto'].includes(mode))throw Error('text, binary or auto');if(mode==='auto')globalThis.localStorage.removeItem('silo-debug-vault-transport');else globalThis.localStorage.setItem('silo-debug-vault-transport',mode);}return transport();},writable:false,configurable:false,enumerable:false});
  Object.defineProperty(globalThis,'__SILO_NATIVE_VAULT__',{value:Object.freeze({version:1,platform:'android',wrap:(name,data)=>call('wrap',name,data),unwrap:(name,data)=>call('unwrap',name,data),
   transport:()=>transport(),wrapBytes:(name,bytes)=>binaryCall(name,OPS.wrap,bytes),unwrapBytes:(name,bytes)=>binaryCall(name,OPS.unwrap,bytes)}),writable:false,configurable:false,enumerable:false});}
 // ---- END silo-vault-wrap ----
 // ---- BEGIN silo-clipboard (SiloClipboard.kt, lib/silo/paste-text.mjs) ----
 // Paste lives in its own document-start script, assets/silo-clipboard.js, injected by SiloClipboard.register right after this one:
 // it carries a private bootstrap value substituted into its own text, which must not pass through this shared script.
 // ---- END silo-clipboard ----
})();
