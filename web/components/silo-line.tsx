'use client';
import {useEffect,useRef,useState,useSyncExternalStore,type KeyboardEvent,type PointerEvent,type ReactNode} from 'react';
import {ArrowDown,ArrowLeftRight,ArrowRight,Check,ChevronRight,Clock,Eye,Hand,Info,MoveVertical,Undo2} from 'lucide-react';
import {SiloAssetIcon} from './silo-asset-icon';
import {SiloSheet} from './silo-app-ui';
import {siloUsd} from './silo-price';
import {siloHaptic,siloWhy} from '@/lib/silo/button-feel.mjs';
import {siloAssetLook} from '@/lib/silo/asset-look.mjs';
import {atomicChipAmounts,atomicQuoteIsFor} from '@/lib/silo/atomic-amount.mjs';
import {REVERSE_IF_FAILS} from '@/lib/silo/atomic-reverse-terms.mjs';
import {atomicPendingServerSnapshot,atomicPendingSnapshot,subscribeAtomicPending} from '@/lib/silo/atomic-pending.mjs';
import {siloLineServerSnapshot,siloLineSnapshot,subscribeSiloLine,type SiloLineEntry} from '@/lib/silo/line-feed.mjs';
import {lineAmount,lineAtomic,lineDeadline,lineDrag,lineFinished,lineLimits,lineMoving,lineOffer,lineRest,lineShare,lineShift,lineShort,lineSteps,lineTravel,lineTrouble,lineWhy,LINE_STEP} from '@/lib/silo/line.mjs';
/* The line (owner, 23 Dec 2026, idea 4), iPhone app only. Two fields, public and private; one line between them. Drag it up and Solana
   becomes Monero, drag it down and it comes back. This screen holds an amount and nothing else: the offer, every check and the swap are the
   two no-bridge panels' own (lib/silo/line-feed.mjs), which stay mounted under it and keep running a swap whatever is on screen. */
type Dir='sol-xmr'|'xmr-sol';
/** The swap's own lock deposit and two network fees (silo-atomic-reverse-panel). Only for the "you do not have enough" line, before anything is signed. */
const SOL_EXTRA=1_645_760;
const solLook=siloAssetLook('sol'),xmrLook=siloAssetLook('xmr');
const useFeed=()=>useSyncExternalStore(subscribeSiloLine,siloLineSnapshot,siloLineServerSnapshot);
const usePending=()=>useSyncExternalStore(subscribeAtomicPending,atomicPendingSnapshot,atomicPendingServerSnapshot);
const toXmr=(steps:number)=>Math.abs(steps)/1000;

export type SiloLineSide={amount:number|null;atomic:string|null;text:string;note:string;busy?:boolean;open:boolean;button?:{label:string;go:()=>void}|null};
export function SiloLine({sol,xmr,prices,concealed,onWay,onSee}:{sol:SiloLineSide;xmr:SiloLineSide;prices:{sol:number;xmr:number}|null;concealed:boolean;onWay:()=>void;onSee:(coin:'sol'|'xmr')=>void}){
 const feed=useFeed(),pending=usePending(),up=feed['sol-xmr'],down=feed['xmr-sol'];
 const box=useRef<HTMLDivElement>(null),press=useRef<{id:number;y:number;moved:boolean;steps:number;edge:boolean}|null>(null);
 const [height,setHeight]=useState(0),[drag,setDrag]=useState<{steps:number;shift:number;over:boolean;up:boolean;held?:boolean}|null>(null),[steps,setSteps]=useState(0),[sheet,setSheet]=useState<Dir|null>(null),[rate,setRate]=useState<number|null>(null);
 useEffect(()=>{const el=box.current;if(!el)return;const read=()=>setHeight(el.clientHeight);read();const watch=new ResizeObserver(read);watch.observe(el);return()=>watch.disconnect();},[]);
 // The last offer's market price keeps the fields in proportion when no prices are loaded (test networks, prices switched off).
 const offered=(up?.offer??down?.offer)?.solPerXmr??null;
 // eslint-disable-next-line react-hooks/set-state-in-effect -- remembers the last market price an offer carried
 useEffect(()=>{if(offered)setRate(offered);},[offered]);
 const solPerXmr=prices?prices.xmr/prices.sol:rate,capXmr=up?.capXmr??down?.capXmr??null;
 const limits=lineLimits({capXmr,lamports:sol.atomic,spendable:xmr.atomic,solPerXmr,up:up?.on===true,down:down?.on===true});
 const moving=pending[0]??null,quiet=Boolean(moving),share=lineShare({sol:sol.amount,xmr:xmr.amount,solPerXmr,concealed}),ended=up?.done.length||down?.done.length,rest=height?Math.min(lineRest(height,share),ended?height-330:height):0;
 const total=solPerXmr&&sol.amount!==null&&xmr.amount!==null?sol.amount/solPerXmr+xmr.amount:null;
 const travel={travelUp:lineTravel({height,steps:limits.up.steps,total,room:rest-190}),travelDown:lineTravel({height,steps:limits.down.steps,total,room:height-rest-190}),limits};
 const now=drag?.steps??steps,shift=drag?drag.shift:lineShift(steps,travel),y=rest+shift,goingUp=drag?drag.up:steps>=0;
 const wallet=!sol.open?'Open your Solana wallet first':!xmr.open?'Open your Monero wallet first':null;
 const side=goingUp?limits.up:limits.down,why=wallet??lineWhy(side,goingUp?'up':'down',capXmr);
 const money=(value:number)=>prices?siloUsd(value*prices.xmr):`${lineAmount(value*1000)} XMR`;
 const say=drag?(drag.over||!now?(drag.over?why:null):`${money(toXmr(now))} goes ${now>0?'private':'public'}`):null;
 const open=(dir:Dir,amount?:number)=>{const limit=dir==='sol-xmr'?limits.up:limits.down;if(wallet||!limit.steps){siloHaptic('error');setDrag({steps:0,shift:dir==='sol-xmr'?-14:14,over:true,up:dir==='sol-xmr'});setTimeout(()=>setDrag(null),2200);return;}
  const next=amount??Math.min(10,limit.steps);setSteps(dir==='sol-xmr'?next:-next);setSheet(dir);siloHaptic('light');};
 const close=()=>{setSheet(null);setSteps(0);};
 const start=(event:PointerEvent<HTMLButtonElement>)=>{if(event.button||!height)return;event.currentTarget.setPointerCapture(event.pointerId);press.current={id:event.pointerId,y:event.clientY,moved:false,steps:0,edge:false};siloHaptic('light');};
 const move=(event:PointerEvent<HTMLButtonElement>)=>{const p=press.current;if(!p||p.id!==event.pointerId)return;const dy=event.clientY-p.y;if(!p.moved&&Math.abs(dy)<6)return;p.moved=true;
  const none={steps:0,why:'off' as const},next=lineDrag({dy,...travel,limits:wallet?{up:none,down:none,cap:limits.cap}:limits});if(next.over&&!p.edge)siloHaptic('select');p.edge=next.over;p.steps=next.steps;setDrag({...next,up:dy<0,held:true});};
 const end=(event:PointerEvent<HTMLButtonElement>)=>{const p=press.current;if(!p||p.id!==event.pointerId)return;press.current=null;setDrag(null);
  if(event.type==='pointercancel')return;if(!p.moved){open(limits.up.steps||!limits.down.steps?'sol-xmr':'xmr-sol');return;}if(p.steps)open(p.steps>0?'sol-xmr':'xmr-sol',Math.abs(p.steps));};
 const keys=(event:KeyboardEvent<HTMLButtonElement>)=>{const by={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[event.key];
  if(event.key==='Escape'){setSteps(0);return;}
  if(event.key==='Enter'||event.key===' '){event.preventDefault();open(steps<0||(!steps&&!limits.up.steps&&limits.down.steps>0)?'xmr-sol':'sol-xmr',Math.abs(steps)||undefined);return;}
  const to=event.key==='Home'?-limits.down.steps:event.key==='End'?limits.up.steps:by===undefined?null:steps+by;if(to===null)return;event.preventDefault();if(!wallet)setSteps(Math.max(-limits.down.steps,Math.min(limits.up.steps,to)));};
 const lowest=-limits.down.steps,words=now?`${lineAmount(now)} XMR goes ${now>0?'private':'public'}`:'Nothing is moving';
 const after=(value:number|null,delta:number)=>value===null?null:Math.max(0,value+delta);
 const field=(coin:'sol'|'xmr',data:SiloLineSide):ReactNode=>{const isX=coin==='xmr',usd=prices?(isX?prices.xmr:prices.sol):null,delta=isX?now/1000:solPerXmr?-now/1000*solPerXmr:0,value=after(data.amount,delta);
  const live=data.open&&!concealed&&value!==null,big=!data.open?'Not open':concealed?<span className="silo-m-hidden" aria-label="Amount hidden"/>:live&&usd!==null?siloUsd(value*usd):live&&now&&delta?`${trim(value)} ${isX?'XMR':'SOL'}`:data.text;
  return <section className="silo-ln-field" data-coin={coin} aria-label={isX?'Private, Monero':'Public, Solana'} style={{background:(isX?xmrLook:solLook).fill,color:(isX?xmrLook:solLook).ink,...(isX?{top:quiet?rest:Math.max(rest,y)}:{height:quiet?rest:Math.min(rest,y)})}}>
   <div className="silo-ln-in"><h2><SiloAssetIcon asset={coin}/>{isX?'private':'public'}</h2><p className="silo-ln-big" data-long={typeof big==='string'&&big.length>9?'':undefined}>{big}</p>
   {!isX&&now>0&&y<232?null:data.busy&&data.open?<p className="silo-ln-note"><i className="silo-m-spin" aria-hidden="true"/>{data.note}</p>:<p className="silo-ln-note">{live&&usd!==null?`${trim(value)} ${isX?'XMR':'SOL'}. `:''}{data.note}</p>}
   {data.button&&<button type="button" className="silo-ln-open" onClick={data.button.go}>{data.button.label}</button>}
   {!quiet&&data.open&&<button type="button" className="silo-ln-plain" onClick={()=>open(isX?'xmr-sol':'sol-xmr')}>{isX?'Turn some Monero into Solana':'Turn some Solana into Monero'}</button>}</div></section>;};
 const done=(['sol-xmr','xmr-sol'] as const).flatMap(dir=>(feed[dir]?.done??[]).map(item=>({...item,dir})))[0]??null,end1=done&&lineFinished(done);
 return <div ref={box} className="silo-ln" data-dragging={drag?.held?'':undefined} data-ready={height?'':undefined}>
  {height>0&&<>{field('sol',sol)}{field('xmr',xmr)}
  <p className="silo-wait-vh" role="status">{moving?lineMoving(moving):''}</p>
  {quiet&&moving?<button type="button" className="silo-ln-way" style={{top:rest}} data-stop={lineTrouble(moving)||undefined} data-turn={moving.phase==='awaiting-xmr'||undefined} onClick={onWay}>{moving.phase==='awaiting-xmr'?<Hand size={22} aria-hidden="true"/>:<i className="silo-m-spin" aria-hidden="true"/>}<span>{lineMoving(moving)}{pending.length>1?` and ${pending.length-1} more`:''}</span><b>Details<ChevronRight size={18} aria-hidden="true"/></b></button>
  :<><span className="silo-ln-band" aria-hidden="true" style={{top:Math.min(rest,y),height:Math.abs(y-rest)}}/>
   <div className="silo-ln-line" style={{transform:`translateY(${y}px)`}}>{say&&<span className="silo-ln-say" role="status">{say}</span>}
    <button type="button" role="slider" aria-orientation="vertical" aria-label="Move money between public and private" aria-valuemin={lowest} aria-valuemax={limits.up.steps} aria-valuenow={now} aria-valuetext={words} aria-describedby="silo-ln-help" className="silo-ln-handle" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={keys}><MoveVertical size={26} aria-hidden="true"/><span>drag</span></button></div></>}
  <p id="silo-ln-help" className="sr-only">Up makes Solana private, down makes Monero public. Use the arrow keys, then Enter to review. Nothing moves until you confirm.</p>
  {done&&end1&&<div className="silo-ln-done" role="status">{end1.good?<Check size={22} aria-hidden="true"/>:<Undo2 size={22} aria-hidden="true"/>}<span><strong>{end1.title}</strong><small>{end1.text}</small></span>
   <button type="button" onClick={()=>{feed[done.dir]?.clear(done.swapId);if(end1.see)onSee(end1.see as 'sol'|'xmr');}}>{end1.see?'See it':'OK'}</button></div>}</>}
  {sheet&&<SiloLineSheet dir={sheet} steps={Math.abs(steps)} limits={limits} both={limits.up.steps>0&&limits.down.steps>0} entry={feed[sheet]} lamports={sol.atomic} prices={prices} onSteps={value=>setSteps(sheet==='sol-xmr'?value:-value)} onTurn={()=>open(sheet==='sol-xmr'?'xmr-sol':'sol-xmr',Math.min(Math.abs(steps),sheet==='sol-xmr'?limits.down.steps:limits.up.steps))} onClose={close}/>}
 </div>;
}
const trim=(value:number)=>value.toLocaleString('en-US',{maximumFractionDigits:value<1?4:3});

/** Confirm: what leaves and what arrives, how long, who sees, what it costs, and what happens if it stops. The last step is a slide. */
function SiloLineSheet({dir,steps,limits,both,entry,lamports,prices,onSteps,onTurn,onClose}:{dir:Dir;steps:number;limits:ReturnType<typeof lineLimits>;both:boolean;entry:SiloLineEntry|null;lamports:string|null;prices:{sol:number;xmr:number}|null;onSteps:(steps:number)=>void;onTurn:()=>void;onClose:()=>void}){
 const goPrivate=dir==='sol-xmr',want=lineAmount(steps),latest=useRef(entry),started=useRef(false),asked=useRef('');
 useEffect(()=>{latest.current=entry;});
 // One offer per amount: set the amount, and once the panel holds it, ask the panel for its offer. An expired or failed offer waits for a tap.
 useEffect(()=>{asked.current='';latest.current?.setAmount(want);},[want,dir]);
 const ready=Boolean(entry&&entry.solanaReady&&entry.walletReady),same=entry?.amount===want;
 useEffect(()=>{if(!ready||!same||entry?.offer||entry?.expired||entry?.quoting||entry?.busy||entry?.error||asked.current===want)return;asked.current=want;latest.current?.getQuote();},[ready,same,want,entry]);
 // The panel started the swap: this sheet is finished. A refusal keeps it open with the panel's own words.
 const running=(entry?.active??0)>0,failed=Boolean(entry?.error);
 useEffect(()=>{if(started.current&&running)onClose();else if(failed)started.current=false;},[running,failed,onClose]);
 const [clock,setClock]=useState(()=>Date.now());useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const offer=same&&entry?.offer&&atomicQuoteIsFor(want,entry.offer.xmrAtomic)?entry.offer:null,cost=lineOffer({dir,offer,lamports,extraLamports:SOL_EXTRA}),left=offer?Math.max(0,Math.floor(offer.expiresAt-clock/1000)):0,busy=entry?.busy===true,loading=entry?.quoting===true;// while a price loads the amount stays put, as in the panels' own form
 const getting=!offer&&!entry?.expired&&!entry?.error&&ready,limit=goPrivate?limits.up:limits.down;
 const card=(coin:'sol'|'xmr')=>{const isX=coin==='xmr',value=isX?toXmr(steps):offer?offer.lamports/1e9:null,usd=prices&&value!==null?siloUsd(value*(isX?prices.xmr:prices.sol)):null;
  return <div className="silo-ln-card" data-coin={coin} style={{background:(isX?xmrLook:solLook).fill,color:(isX?xmrLook:solLook).ink}}><span><SiloAssetIcon asset={coin}/>{isX?'private':'public'}</span>
   <strong>{isX?`${want} XMR`:cost?`${lineShort(cost.sol)} SOL`:getting?<i className="silo-m-spin" aria-hidden="true"/>:'-'}</strong><small>{usd??(isX?(goPrivate?'arrives in Monero':'leaves your Monero'):goPrivate?'leaves your Solana':'arrives in Solana')}</small></div>;};
 const row=(icon:ReactNode,title:string,text:ReactNode)=><li>{icon}<span><strong>{title}</strong><small>{text}</small></span></li>;
 const error=entry?.error||cost?.short||(!ready&&entry?(entry.solanaReady?'Your Monero wallet is not ready yet. This goes on by itself once it is.':'Open your Solana wallet first.'):'');
 return <SiloSheet open tall onClose={busy?noop:onClose} title={<>{goPrivate?'make it private':'make it spendable'}<span className="silo-stop" aria-hidden="true">.</span></>}>
  <div className="silo-ln-sheet">
   <div className="silo-ln-cards">{card(goPrivate?'sol':'xmr')}{both?<button type="button" className="silo-ln-turn" aria-label={goPrivate?'Turn around: Monero into Solana':'Turn around: Solana into Monero'} disabled={busy||loading} {...siloWhy([!busy&&loading,GETTING])} onClick={onTurn}><ArrowRight size={24} aria-hidden="true"/></button>:<i className="silo-ln-turn" aria-hidden="true"><ArrowRight size={24}/></i>}{card(goPrivate?'xmr':'sol')}</div>
   <div className="silo-ln-chips" role="group" aria-label="Amount in XMR">{chips(entry?.capXmr??null,steps,limit.steps).map(item=><button key={item.steps} type="button" aria-pressed={item.steps===steps} disabled={busy||loading||item.steps>limit.steps} {...siloWhy([item.steps>limit.steps,lineWhy(limit,goPrivate?'up':'down',entry?.capXmr??null)],[!busy&&loading,GETTING])} onClick={()=>{onSteps(item.steps);siloHaptic('select');}}>{item.text}</button>)}</div>
   <ul className="silo-ln-rows">
    {row(<Clock size={22} aria-hidden="true"/>,goPrivate?'Usually about 40 minutes':'Usually about 30 minutes',goPrivate?'It can take longer. Once your SOL is locked you can close Silo, then open it again to finish.':'It can take longer. You confirm the Monero payment, then open Silo again before the deadline to collect.')}
    {row(<Eye size={22} aria-hidden="true"/>,goPrivate?'Leaving Solana is public':'Arriving on Solana is public',`Anyone can see it, with the amount and time. Grain is the other side of the swap and sees both sides.`)}
    {row(<Info size={22} aria-hidden="true"/>,'Prices move',cost?`You will hold ${goPrivate?'Monero':'Solana'}, not dollars. The ${cost.spread}% spread is counted, network fees are extra.`:`You will hold ${goPrivate?'Monero':'Solana'}, not dollars. The exact price comes with the offer.`)}
    {row(<Undo2 size={22} aria-hidden="true"/>,'If it stops halfway',goPrivate?REVERSE_IF_FAILS:'Nothing leaves your wallet until you confirm the XMR. After that, if you miss the deadline, it comes back only once the other side undoes its part.')}
   </ul>
   <details className="silo-ln-terms"><summary>All conditions</summary><dl>{goPrivate&&<div><dt>Deposit</dt><dd>0.00163576 SOL is held with your SOL while the swap runs. It comes back to your Solana wallet when the swap ends.</dd></div>}{(entry?.terms??[]).map(([term,text])=><div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl></details>
   <div className="silo-ln-foot">{error?<p className="exposure-error" role="alert">{error}</p>:<p className="silo-ln-hold" role="timer" aria-live="off">{offer?`This price holds for ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`:entry?.expired?'That price ran out. Nothing was started.':getting?'Getting your price':''}</p>}
    {entry?.expired||entry?.error?<button type="button" className="silo-primary silo-ln-go" data-primary disabled={!ready||entry.quoting||busy} aria-busy={entry.quoting||undefined} onClick={()=>{latest.current?.setAmount(want);asked.current='';}}>{entry.quoting?'Getting your price':'Get a new price'}</button>
    :<button type="button" className="silo-primary silo-ln-go" data-primary disabled={!offer||busy||!ready||Boolean(cost?.short)} aria-busy={busy||getting||undefined} data-confirm="slide" data-confirm-key={`${dir}:${want}:${offer?.expiresAt??0}`} {...siloWhy([!busy&&!ready,'Both wallets need to be open.'],[Boolean(cost?.short),'Choose a smaller amount.'],[!offer&&!busy,'The price is not here yet.'])} onClick={()=>{started.current=true;latest.current?.swap();}}>{busy?'Starting':getting?'Getting your price':'Slide to move'}</button>}</div>
  </div></SiloSheet>;
}
const noop=()=>{},GETTING='Your price is on its way. Then you can change the amount.';
/** The swap's own quick amounts, and the dragged one when it is none of them. */
function chips(capXmr:string|null,steps:number,max:number){
 const quick=atomicChipAmounts(capXmr).map((text:string)=>Number((lineAtomic(text)??BigInt(0))/LINE_STEP)),all=quick.includes(steps)?quick:[...quick.filter((value:number)=>value!==(steps>quick[1]?quick[0]:quick[quick.length-1])||max<1),steps].sort((a:number,b:number)=>a-b);
 return all.map((value:number)=>({steps:value,text:lineAmount(value)}));
}

/** On its way: where the money is now, and the one time that matters. The panel's own full card opens under it. */
export function SiloLineWay({solOpen,xmrOpen,onOpen,details,onDetails,onDone}:{solOpen:boolean;xmrOpen:boolean;onOpen:(coin:'sol'|'xmr')=>void;details:boolean;onDetails:(open:boolean)=>void;onDone:()=>void}){
 const pending=usePending(),feed=useFeed(),[now,setNow]=useState(()=>new Date());
 useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),15000);return()=>clearInterval(timer);},[]);
 const trouble=pending.some(lineTrouble);
 // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the full card once when a swap leaves its usual path
 useEffect(()=>{if(trouble)onDetails(true);},[trouble]);
 // When the last one ends, the line itself says how it went.
 const ended=(['sol-xmr','xmr-sol'] as const).some(dir=>(feed[dir]?.done.length??0)>0),leave=!pending.length&&ended;
 // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it ends
 useEffect(()=>{if(leave)onDone();},[leave]);
 // A swap is kept encrypted inside the Monero wallet, so a locked one cannot say whether something is on its way. It must not say that nothing is.
 if(!xmrOpen)return <section className="silo-ln-step"><p role="status"><strong>Monero is locked.</strong> If a swap is on its way, it waits until you unlock, and its deadlines keep running.</p><button type="button" className="silo-primary silo-ln-go" onClick={()=>onOpen('xmr')}>Unlock Monero</button></section>;
 if(!pending.length)return <section className="silo-ln-step"><p role="status">Nothing is on its way.</p><button type="button" className="silo-primary silo-ln-go" onClick={onDone}>Back to the line</button></section>;
 return <>{pending.map(item=>{const steps=lineSteps(item),deadline=lineDeadline(item,now);return <div key={item.swapId} className="silo-ln-track">
  <p className="silo-ln-from">{item.dir==='sol-xmr'?`${lineShort(item.sol)} SOL to ${item.xmr} XMR`:`${item.xmr} XMR to ${lineShort(item.sol)} SOL`}</p>
  <ol className="silo-ln-steps">{steps.map((step,i)=><li key={i} data-state={step.state} aria-current={step.state==='now'?'step':undefined}><i aria-hidden="true">{step.state==='done'?<Check size={18}/>:step.state==='now'?(item.phase==='awaiting-xmr'?<Hand size={18}/>:<b className="silo-m-spin"/>):null}</i><span><strong>{step.text}</strong>{step.small&&<small>{step.small}</small>}</span></li>)}</ol>
  {item.dir!=='sol-xmr'&&item.phase==='awaiting-xmr'&&<button type="button" className="silo-primary silo-ln-go" onClick={()=>{location.hash='#wallets/xmr';}}>Review in Monero wallet</button>}
  {!solOpen&&item.dir==='sol-xmr'&&<div className="silo-ln-by" role="status"><strong>Solana is locked</strong><p>Silo needs it open to finish this swap. The deadlines keep running.</p><button type="button" className="silo-primary silo-ln-go" onClick={()=>onOpen('sol')}>Unlock Solana</button></div>}
  {deadline&&<div className="silo-ln-by"><strong>{deadline.title}</strong><p>{deadline.text}</p></div>}</div>;})}
  <button type="button" className="silo-ln-more" aria-expanded={details} onClick={()=>onDetails(!details)}><ArrowLeftRight size={18} aria-hidden="true"/>{details?'Hide the full record':'Everything about this swap'}<ArrowDown size={18} aria-hidden="true"/></button></>;
}
