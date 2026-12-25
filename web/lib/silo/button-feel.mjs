// How buttons feel in the iPhone app (owner, 23 Dec 2026). Presentation only, iPhone app only: nothing here signs, sends or
// decides anything. A button marked data-confirm="hold" or "slide" keeps its own onClick; this file lets that click through
// once, after the gesture finished. The web and the Android app never install it, so their buttons stay plain taps.
//  - data-confirm="hold"   keep the finger down until the button fills (payments: money leaves to someone)
//  - data-confirm="slide"  carry the circle to the other end (swaps: one of your coins becomes another)
//  - data-confirm-key      what is being agreed to. If it, the wording or the enabled state changes mid-gesture, it is called off.
//  - data-why              why a grey button is grey; a tap on it says so.
// Every gesture has a plain way: a short tap, a keyboard or VoiceOver opens a small card with a button that does the same.
export const SILO_HOLD_MS=1000,SILO_SLIDE_DONE=.9,SILO_THUMB=48,SILO_THUMB_GAP=4,SILO_COPIED_MS=1600;
const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Reasons in reading order; the first one that applies is shown. Spread on the button: {...siloWhy([!to,'Add who gets it first.'])}. */
export function siloWhy(...pairs){const hit=pairs.find(([missing])=>Boolean(missing));return hit?{'data-why':hit[1],'aria-description':hit[1]}:{};}

/** A small buzz through the app shell. light | select | success | error. Silent where there is no shell. */
export function siloHaptic(kind){try{globalThis.__SILO_HAPTIC__?.play(kind);}catch{/* No buzz is never an error. */}}

/** Something was wrong: the field shakes and the phone buzzes. The words that say what was wrong stay on the screen. */
export function siloShake(el){siloHaptic('error');if(!el||reduced()||typeof el.animate!=='function')return;
 el.animate([0,-9,8,-6,5,-3,0].map(x=>({transform:`translateX(${x}px)`})),{duration:380,easing:'cubic-bezier(.36,.07,.19,.97)'});}

/** The button grows into the screen it opens. `open` always runs, once. */
export function siloGrow(el,fill,open){
 if(!el||reduced()){open();return;}
 const box=el.getBoundingClientRect(),grow=document.createElement('div');grow.className='silo-tile-grow';grow.style.background=fill;
 const set=(l,t,w,h,r)=>Object.assign(grow.style,{left:`${l}px`,top:`${t}px`,width:`${w}px`,height:`${h}px`,borderRadius:`${r}px`});
 set(box.left,box.top,box.width,box.height,Math.min(box.height/2,34));document.body.appendChild(grow);void grow.offsetWidth;set(0,0,innerWidth,innerHeight,0);
 setTimeout(()=>{try{open();}finally{grow.style.opacity='0';setTimeout(()=>grow.remove(),260);}},300);}

/** Unlock worked: the spinner's circle turns into a check and opens into the home. `box` is where the button was. */
export function siloOpened(box){siloHaptic('success');if(!box||reduced())return;
 const dot=document.createElement('div');dot.className='silo-opened';dot.setAttribute('aria-hidden','true');
 dot.innerHTML='<i></i><svg viewBox="0 0 24 24" width="28" height="28"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/></svg>';
 const x=box.left+box.width/2,y=box.top+box.height/2,far=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
 dot.style.left=`${x-28}px`;dot.style.top=`${y-28}px`;dot.style.setProperty('--far',String(Math.ceil(far/28)+1));
 document.body.appendChild(dot);setTimeout(()=>dot.remove(),900);}

/** How far the circle may travel, and whether letting go there means yes. */
export const siloSlideTravel=width=>Math.max(0,width-SILO_THUMB-2*SILO_THUMB_GAP);
export const siloSlideDone=(moved,travel)=>travel>0&&moved>=travel*SILO_SLIDE_DONE;

const TIPS={hold:'Keep your finger down until the button fills.',slide:'Slide the circle all the way across.'};

export function installSiloButtonFeel(doc=document){
 const off=[],on=(target,type,fn,opts)=>{target.addEventListener(type,fn,opts);off.push(()=>target.removeEventListener(type,fn,opts));};
 let press=null,tip=null,passing=null,swallowUntil=0,touched=0;

 // One agreement, one set of terms: any change to the button while a gesture or its card is open calls it off.
 const watch=(el,changed)=>{const key=el.getAttribute('data-confirm-key'),words=el.textContent;
  const seen=new MutationObserver(()=>{if(!el.isConnected||el.disabled||el.getAttribute('data-confirm-key')!==key||el.textContent!==words)changed();});
  seen.observe(el,{attributes:true,attributeFilter:['disabled','data-confirm-key'],childList:true,characterData:true,subtree:true});return()=>seen.disconnect();};

 const closeTip=()=>{if(!tip)return;const t=tip;tip=null;clearTimeout(t.timer);t.stop?.();t.el.remove();};
 const say=(el,text,agree,focus)=>{
  closeTip();const card=doc.createElement('div');card.className='silo-tip';card.setAttribute('role',agree?'group':'status');
  const line=doc.createElement('span');line.textContent=text;card.append(line);
  let go=null;if(agree){card.setAttribute('aria-label',text);go=doc.createElement('button');go.type='button';go.textContent='Or tap here to confirm';go.addEventListener('click',()=>{closeTip();accept(el);});card.append(go);}
  doc.body.append(card);
  const box=el.getBoundingClientRect(),own=card.getBoundingClientRect(),x=Math.min(Math.max(box.left+box.width/2,own.width/2+12),innerWidth-own.width/2-12),below=box.top<own.height+24;
  card.style.left=`${x-own.width/2}px`;card.style.top=`${below?box.bottom+12:box.top-own.height-12}px`;card.style.setProperty('--tail',`${box.left+box.width/2-x+own.width/2}px`);if(below)card.dataset.below='';
  if(!reduced()&&card.animate)card.animate([{opacity:0,transform:`translateY(${below?-6:6}px) scale(.97)`},{opacity:1,transform:'none'}],{duration:160,easing:'cubic-bezier(.23,1,.32,1)'});
  tip={el:card,stop:agree?watch(el,closeTip):null,timer:agree?0:setTimeout(closeTip,3200)};if(focus)go?.focus();};

 const accept=el=>{if(!el.isConnected||el.disabled)return;siloHaptic('success');passing=el;try{el.click();}finally{passing=null;}};
 const drop=()=>{const p=press;if(!p)return null;press=null;clearTimeout(p.timer);p.stop();p.el.removeAttribute('data-holding');p.el.removeAttribute('data-sliding');p.el.style.removeProperty('--slide');return p;};
 const finish=()=>{const p=press;if(!p)return;const el=p.el;drop();swallowUntil=Infinity;accept(el);};   // the finger is still down: its own click is not a second yes

 on(doc,'pointerdown',event=>{touched=Date.now();if(tip&&!tip.el.contains(event.target))closeTip();if(swallowUntil===Infinity)swallowUntil=0;
  const el=event.target?.closest?.('button[data-confirm]');if(!el||el.disabled||event.button||event.isPrimary===false||press)return;
  const kind=el.dataset.confirm,box=el.getBoundingClientRect();
  press={el,kind,id:event.pointerId,x:event.clientX,y:event.clientY,box,moved:0,travel:siloSlideTravel(box.width),timer:0,stop:watch(el,drop)};
  if(kind==='hold'){el.setAttribute('data-holding','');siloHaptic('light');press.timer=setTimeout(finish,SILO_HOLD_MS);}
 },true);
 on(doc,'pointermove',event=>{const p=press;if(!p||event.pointerId!==p.id)return;
  if(p.kind==='hold'){const b=p.box,far=24;if(event.clientX<b.left-far||event.clientX>b.right+far||event.clientY<b.top-far||event.clientY>b.bottom+far)drop();return;}
  const moved=Math.min(Math.max(event.clientX-p.x,0),p.travel);if(moved>4&&!p.el.hasAttribute('data-sliding')){p.el.setAttribute('data-sliding','');siloHaptic('light');}
  if(siloSlideDone(moved,p.travel)!==siloSlideDone(p.moved,p.travel))siloHaptic('select');
  p.moved=moved;p.el.style.setProperty('--slide',`${moved}px`);
 },true);
 on(doc,'pointerup',event=>{if(swallowUntil===Infinity)swallowUntil=Date.now()+80;const p=press;if(!p||event.pointerId!==p.id)return;
  if(p.kind==='slide'&&siloSlideDone(p.moved,p.travel)){finish();swallowUntil=Date.now()+80;return;}
  const tapped=p.kind==='hold'||p.moved<10;drop();if(tapped)say(p.el,TIPS[p.kind],true,false);
 },true);
 on(doc,'pointercancel',event=>{if(press&&event.pointerId===press.id)drop();if(swallowUntil===Infinity)swallowUntil=0;},true);
 on(globalThis,'blur',()=>{drop();});on(globalThis,'silo-native-hide',()=>{drop();closeTip();});

 on(doc,'click',event=>{
  const stop=()=>{event.preventDefault();event.stopImmediatePropagation();};
  if(Date.now()<swallowUntil&&!passing){swallowUntil=0;stop();return;}
  const el=event.target?.closest?.('button[data-confirm]');
  if(el){if(passing===el)return;stop();if(event.detail===0&&!el.disabled)say(el,TIPS[el.dataset.confirm],true,true);return;}   // keyboard, VoiceOver, Switch Control
  if(event.target?.closest?.('[role=switch]')){siloHaptic('select');return;}
  // A disabled button takes no taps of its own (silo-app.css lets them through to what is behind it), so look for one under the finger.
  if(!event.detail)return;
  const grey=[...doc.querySelectorAll('button[data-why]:disabled')].find(b=>{const r=b.getBoundingClientRect();return r.width&&event.target.contains?.(b)&&event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom;});
  if(grey){siloHaptic('light');say(grey,grey.dataset.why,false,false);}
 },true);
 on(doc,'keydown',event=>{if(event.key==='Escape')closeTip();},true);
 on(globalThis,'scroll',closeTip,true);on(globalThis,'resize',closeTip);

 // An error that appears because of something the person just did: buzz once. The shake itself is CSS on the message.
 const ERR='.exposure-error,.silo-verify-fail';
 const errors=new MutationObserver(list=>{if(Date.now()-touched>30000)return;for(const m of list)for(const n of m.addedNodes)if(n.nodeType===1&&(n.matches(ERR)||n.querySelector(ERR))){siloHaptic('error');return;}});
 errors.observe(doc.body,{childList:true,subtree:true});off.push(()=>errors.disconnect());
 return()=>{drop();closeTip();for(const f of off)f();};
}
