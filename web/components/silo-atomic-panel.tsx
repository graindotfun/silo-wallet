'use client';
import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {sessionRpcFetch} from '@/lib/browser-rpc-session.mjs';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {atomicIdlePhase,atomicRateText,atomicRecordActive,atomicSendBy,atomicTargetConfirmations,createAtomicDriver,ATOMIC_POLL_MS} from '@/lib/silo/atomic-driver.mjs';
import {SiloAssetIcon} from '@/components/silo-asset-icon';
import {SiloConfirmMeter,SiloWaitBar,SiloWaitDot} from '@/components/silo-wait';
import {publishAtomicPending} from '@/lib/silo/atomic-pending.mjs';
import {SiloLineFeed} from '@/components/silo-line-feed';
import {atomicForwardStatus,atomicForwardFinal} from '@/lib/silo/atomic-status-copy.mjs';
import {siloUnits} from '@/lib/silo/amounts.mjs';
import {ATOMIC_DIRECTION_TEXT,atomicChipAmounts,atomicOverCap,atomicQuoteBody,atomicQuoteIsFor} from '@/lib/silo/atomic-amount.mjs';
/** "Swap XMR to SOL, no bridge (beta)". The user sends XMR to a joint Monero address; the maker has already locked SOL in a Solana program;
 * the claim reveals the user's secret on chain and delivers the SOL to her own Silo Solana address. If the maker refunds, the revealed
 * maker secret lets her recover the XMR. This panel NEVER signs with the user's Solana wallet key: the only transaction is the claim,
 * signed by a throwaway fee-payer key kept inside the (encrypted) swap record. */
export type SiloAtomicKeys={primaryAddress:string;privateSpendKey:string;privateViewKey:string;restoreHeight:number};
export type SiloAtomicQuote={quoteId:string;swapId:string;xmrAtomic:string;lamports:number;gasLamports?:number;solPerXmr:number;spreadBps:number;siloFeeBps?:number;priceSource?:string;expiresAt:number};
type SwapRecord={kind:string;swapId:string;status:string;result?:string;quote:SiloAtomicQuote;[key:string]:unknown};
export type SiloAtomicNativeBridge={sessionKey?:number;network:'mainnet'|'stagenet';available:boolean;records:()=>SwapRecord[];saveRecord:(record:SwapRecord)=>Promise<void>;lockStatus:(query:{address:string;amountAtomic:string})=>Promise<{found:boolean;txid:string|null;confirmations:number|null;height:number|null}>;daemonHeight:()=>Promise<number|null>;prepareLock:(request:{address:string;amountAtomic:string;swapId:string;expiresAt:number})=>Promise<void>;sweepRecovery:(keys:SiloAtomicKeys)=>Promise<string[]>;watchJoint?:(keys:{primaryAddress:string;privateViewKey:string;restoreHeight:number})=>Promise<{atomic:string;confirmations:number}|null>;cancelScan?:(keys:{primaryAddress:string;privateViewKey:string;restoreHeight:number})=>Promise<void>;releaseScan?:(keys:{primaryAddress:string;privateViewKey:string;restoreHeight:number})=>Promise<void>};
type View={record:SwapRecord;phase:string;confirmations:number|null;notice?:string;recoveryKeys?:SiloAtomicKeys;refundFrom?:number|null;resumedPhase?:string|null};
// Round-3 design (owner-approved for preparation, 4 Nov 2026; HANDOFF-SPEC.md). Every number on this screen comes from the live
// maker quote (solPerXmr, spreadBps, lamports, gasLamports, priceSource) or the swap record; CLAIM_FEE is the protocol constant.
const CLAIM_FEE=5000,DEADLINE_MARGIN_S=300;
type Now={tone:'wait'|'act'|'warn';kicker:string;title:string;body:string;meter?:number;facts?:[string,string][];next:string;notice?:string};
type Stop={id:string;label:string;detail?:string;state:'done'|'now'|'next'|'stop'};
const KEEP:[string,string]=['Needs','Silo open with Monero unlocked'];
// Leave and return (owner decision, 5 Nov 2026): no idle-lock hold, and the page never has to stay open. The swap record is encrypted in
// the wallet; every unlock resumes it (runAll below), and the claim needs only the record's own fee payer, not the user's key.
const TERMS:[string,string][]=[['You can close Silo','Keep Silo open only until you confirm the XMR payment in your Monero wallet. After that you can close this page, lock your phone or let Silo lock itself: the swap is saved, encrypted, in your wallet. Nothing runs in the background, so open and unlock Silo again before the claim deadline so it can try the SOL claim. The Monero confirmations take about half an hour.'],['Send the XMR soon','The maker locks the SOL first. If your XMR has not arrived in about 30 minutes, the maker cancels and nothing is spent.'],['A claim deadline','Silo shows it as soon as the SOL is locked. If you are not back in Silo before it, the SOL can no longer be claimed. Getting your XMR back then needs the maker to return the SOL lock and reveal its key part; expiry alone does not return your XMR. Once the maker has, open and unlock Silo and it returns the XMR.'],['Beta','Small amounts only. Software not externally audited.']];
/** What the claim delivers: the escrow plus the rest of the maker's fee allowance after the one claim fee (E18: exact to the lamport). */
export function atomicYouGetLamports(quote:{lamports:number;gasLamports?:number}){const gas=Number.isSafeInteger(quote.gasLamports)&&(quote.gasLamports as number)>0?quote.gasLamports as number:0;return quote.lamports+(gas?gas-CLAIM_FEE:0);}
const clockText=(seconds:number|null|undefined)=>{if(!Number.isFinite(seconds))return '-';const at=new Date((seconds as number)*1000),now=new Date();const hm=at.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false});return at.toDateString()===now.toDateString()?`${hm} today`:`${hm} ${at.toLocaleDateString([],{day:'numeric',month:'short'})}`;};
/** "3 h 40 min left" / "25 min left" / "less than a minute left", from the record's own time and this page's clock. */
const leftText=(seconds:number|null|undefined,nowMs:number)=>{if(!Number.isFinite(seconds))return '';const left=Math.floor((seconds as number)-nowMs/1000);if(left<=0)return '';const minutes=Math.floor(left/60);if(minutes<1)return 'less than a minute left';const h=Math.floor(minutes/60),m=minutes%60;return h?`${h} h ${m} min left`:`${m} min left`;};
const untilText=(seconds:number|null|undefined,nowMs:number)=>{const left=leftText(seconds,nowMs);return left?`${clockText(seconds)} · ${left}`:clockText(seconds);};
const WIDE_QUERY='(min-width:1100px)';
const subscribeWide=(changed:()=>void)=>{if(typeof matchMedia!=='function')return ()=>{};const query=matchMedia(WIDE_QUERY);query.addEventListener('change',changed);return ()=>query.removeEventListener('change',changed);};
const wideSnapshot=()=>typeof matchMedia==='function'&&matchMedia(WIDE_QUERY).matches;
const countdown=(seconds:number)=>{const left=Math.max(0,Math.floor(seconds));return `${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;};
const sourceName=(source:unknown)=>source==='coingecko'?'CoinGecko':typeof source==='string'&&/^[\w .-]{1,40}$/.test(source)?source:null;
async function post(action:string,body:unknown){
 // Through the RPC session helper: it opens (and once renews) the short-lived Silo connection session these routes require.
 const response=await sessionRpcFetch(`/api/silo/atomic/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result:unknown=await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(Error(typeof (result as {error?:unknown})?.error==='string'?(result as {error:string}).error:'The swap service is unavailable right now.'),{userFacing:response.status===422});
 return result;
}
/** The program id comes from the server's public configuration and is set explicitly before the flow is used. */
async function loadFlow(programId:string){
 const solModule=await import('@/lib/silo/atomic-swap/sol.mjs');
 solModule.setProgramId(programId);
 return import('@/lib/silo/atomic-swap/alice-flow.mjs');
}
const sol=(lamports:number)=>siloUnits(String(lamports),9),xmrText=(atomic:string)=>siloUnits(atomic,12);
export function SiloAtomicPanel({enabled=false,network='mainnet',programId=null,claimer=null,bridge=null,capXmr=null}:{enabled?:boolean;network?:'mainnet'|'devnet';programId?:string|null;claimer?:string|null;bridge?:SiloAtomicNativeBridge|null;capXmr?:string|null}){
 const [amount,setAmountText]=useState(''),[quote,setQuote]=useState<SiloAtomicQuote|null>(null),[quoting,setQuoting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // Desktop rail (1100 px and up) opens All steps; read without a state update in an effect, and closed on the server.
 const wide=useSyncExternalStore(subscribeWide,wideSnapshot,()=>false);
 // The amount held now, known at once and not only after the next render: an offer belongs to one of these and to no other. Every change of the
 // amount makes a new one, so an answer that comes late, for an amount that has changed since, is dropped instead of shown or started.
 const held=useRef({amount:''}),starting=useRef(false);
 const setAmount=useCallback((value:string)=>{held.current={amount:value};setAmountText(value);},[]);
 const [views,setViews]=useState<Record<string,View>>({}),[ready,setReady]=useState(false),[clock,setClock]=useState(()=>Date.now());
 const bridgeRef=useRef(bridge),driver=useRef<ReturnType<typeof createAtomicDriver>|null>(null),running=useRef(false);
 useEffect(()=>{bridgeRef.current=bridge;});
 // The driver talks to the wallet only through this stable proxy, so a re-issued bridge never restarts a swap.
 useEffect(()=>{
  if(!enabled||!programId)return;let live=true;
  void loadFlow(programId).then(flow=>{
   if(!live)return;
   const need=()=>{const current=bridgeRef.current;if(!current)throw Error('Open your Monero wallet to continue the swap.');return current;};
   driver.current=createAtomicDriver({flow,post,network,bridge:{saveRecord:(record:SwapRecord)=>need().saveRecord(record),lockStatus:(query:{address:string;amountAtomic:string})=>need().lockStatus(query),prepareLock:(request:{address:string;amountAtomic:string;swapId:string;expiresAt:number})=>need().prepareLock(request),daemonHeight:()=>need().daemonHeight(),sweepRecovery:(keys:SiloAtomicKeys)=>need().sweepRecovery(keys)}});
   setReady(true);
  }).catch(()=>{if(live)setError('The swap code could not be loaded.');});
  return()=>{live=false;driver.current=null;setReady(false);};
 },[enabled,programId,network]);
 // After a reload or an unlock, the first view of a swap that was already running says so once, until its next phase change.
 const [loadedAt]=useState(()=>Date.now());
 const runAll=useCallback(async()=>{
  const current=bridgeRef.current,active=driver.current;if(!current?.available||!active||running.current)return;running.current=true;
  try{
   for(const record of current.records().filter(atomicRecordActive)){
    try{const view=await active.tick(record) as View;setViews(previous=>({...previous,[record.swapId]:{...view,resumedPhase:previous[record.swapId]?previous[record.swapId].resumedPhase??null:Number(record.acceptedAt)*1000<loadedAt?view.phase:null}}));}
    catch(failure){setViews(previous=>({...previous,[record.swapId]:{record,phase:previous[record.swapId]?.phase??atomicIdlePhase(record),confirmations:previous[record.swapId]?.confirmations??null,notice:'Checking again shortly.'}}));void failure;}
   }
  }finally{running.current=false;}
 },[loadedAt]);
 // Resume: whenever the wallet bridge appears, every saved swap that is not done continues; then every 20 s while this page is open.
 const available=Boolean(bridge?.available);
 useEffect(()=>{
  if(!enabled||!ready||!available)return;void runAll();
  const timer=setInterval(()=>void runAll(),ATOMIC_POLL_MS);const tick=setInterval(()=>setClock(Date.now()),1000);
  return()=>{clearInterval(timer);clearInterval(tick);};
 },[enabled,ready,available,runAll]);
 // Saved swaps are listed whenever the Monero wallet is open, also while it is held from sending (for example until its backup is
 // verified again): a swap in progress never looks gone. They advance only while the wallet is available.
 const activeRecords=(bridge?bridge.records():[]).filter(atomicRecordActive);
 const finished=Object.values(views).filter(view=>!atomicRecordActive(view.record));
 const amountValid=/^\d{1,4}(\.\d{1,12})?$/.test(amount)&&Number(amount)>0;
 const quoteLive=quote!==null&&Math.floor(clock/1000)<quote.expiresAt;
 const solanaReady=typeof claimer==='string'&&claimer.length>0,walletReady=Boolean(bridge?.available);
 async function getQuote(){
  const asked=held.current;if(!amountValid||quoting||asked.amount!==amount)return;setQuoting(true);setError('');setQuote(null);
  try{const result=await post('quote',atomicQuoteBody(amount)) as SiloAtomicQuote;if(typeof result?.xmrAtomic!=='string'||!Number.isSafeInteger(result.lamports))throw Error('The quote could not be read.');
   if(held.current!==asked)return;if(!atomicQuoteIsFor(asked.amount,result.xmrAtomic))throw Error('The quote is for another amount.');
   setQuote(result);setClock(Date.now());}
  catch(failure){if(held.current===asked)setError(failure instanceof Error&&(failure as {userFacing?:boolean}).userFacing?failure.message:'A quote is unavailable right now. Nothing was started.');}
  finally{setQuoting(false);}
 }
 async function swap(){
  const active=driver.current;if(!active||!quote||!quoteLive||!solanaReady||!walletReady||busy||starting.current||activeRecords.length>0)return;
  // The last look before anything starts: an offer that ran out while the app was away, or that is not for the amount held now, starts nothing.
  if(quote.expiresAt<=Math.floor(Date.now()/1000)){setClock(Date.now());return;}
  if(!atomicQuoteIsFor(held.current.amount,quote.xmrAtomic)){setQuote(null);setError('That offer was for another amount. Nothing was started. Get a new one.');return;}
  starting.current=true;setBusy(true);setError('');
  try{await active.start({quote,claimer:claimer as string});setQuote(null);setAmount('');await runAll();}
  catch(failure){setError(failure instanceof Error&&(failure as {userFacing?:boolean}).userFacing?failure.message:'The swap could not be started. Nothing was sent; check Unfinished swaps below before trying again.');}
  finally{starting.current=false;setBusy(false);}
 }
 const [revealed,setRevealed]=useState<Record<string,boolean>>({});
 // While a swap is running or just finished, the task selector steps back (shell CSS: .silo-app[data-sx-active] .silo-task).
 const root=useRef<HTMLElement|null>(null);
 const engaged=enabled&&(activeRecords.length>0||finished.length>0);
 useEffect(()=>{const app=root.current?.closest('.silo-app');if(!app)return undefined;if(engaged)app.setAttribute('data-sx-active','');else app.removeAttribute('data-sx-active');return()=>{app.removeAttribute('data-sx-active');};},[engaged]);
 // Home and Activity show a pending-swap card from this summary (lib/silo/atomic-pending.mjs). Empty while Silo is locked.
 // Published even while this direction is switched off, so a kept record still shows (read-only) on Home and Activity (748-M2).
 const liveOf=(record:SwapRecord)=>{const view=views[record.swapId],target=atomicTargetConfirmations(record),conf=Math.max(0,Math.min(target,Number.isFinite(view?.confirmations)?view?.confirmations as number:Number(record.xmrConfirmations??0)||0));return {confirmations:(view?.phase??atomicIdlePhase(record))==='confirming'?conf:null,confirmTarget:target};};
 const pendingKey=JSON.stringify(activeRecords.map(record=>{const t1=Number(record.t1);return {...{swapId:record.swapId,short:record.swapId.slice(0,4).toUpperCase(),phase:views[record.swapId]?.phase??atomicIdlePhase(record),xmr:xmrText(record.quote.xmrAtomic),sol:sol(atomicYouGetLamports(record.quote)),claimBy:Number.isSafeInteger(t1)?t1-DEADLINE_MARGIN_S:null,sendBy:atomicSendBy(record)},...liveOf(record)};}));
 useEffect(()=>{publishAtomicPending(JSON.parse(pendingKey));},[pendingKey]);
 useEffect(()=>()=>publishAtomicPending([]),[]);
 const nowFor=(view:View):Now=>{
  const {record}=view,target=atomicTargetConfirmations(record);
  const xmr=xmrText(record.quote.xmrAtomic),t1=Number(record.t1),claimBy=Number.isFinite(t1)?t1-DEADLINE_MARGIN_S:null,deadline:[string,string]=['Claim deadline',untilText(claimBy,clock)];
  const leave=`You can close this. Your SOL waits for you until ${clockText(claimBy)}. Open Silo to collect it.`;
  const n=Math.max(0,Math.min(target,Number.isFinite(view.confirmations)?view.confirmations as number:Number(record.xmrConfirmations??0)||0));
  const plain=atomicForwardStatus(view.phase,{xmr,target,confirmations:n}),body=[plain.detail,plain.eta].filter(Boolean).join(' ');
  switch(view.phase){
   case 'checking-lock':return {tone:'wait',kicker:'Now',title:plain.headline,body:body,next:plain.nextAction};
   case 'awaiting-xmr':return {tone:'act',kicker:`Your step · send by ${untilText(atomicSendBy(record),clock)}`,title:plain.headline,body:body,facts:[['Keep','Silo open until you confirm the payment']],next:plain.nextAction};
   case 'confirming':return {tone:'wait',kicker:'Monero confirmations',title:plain.headline,meter:n,body:body,facts:[deadline],next:plain.nextAction,notice:leave};
   case 'claiming':return {tone:'wait',kicker:'Now',title:plain.headline,body:body,facts:[deadline],next:plain.nextAction,notice:'You can close this, but nothing runs while Silo is closed or locked. If the claim has not landed yet, open and unlock Silo before the deadline so it can send it again.'};
   case 'awaiting-refund':return {tone:'warn',kicker:`Claim deadline passed at ${clockText(Number.isFinite(t1)?t1-DEADLINE_MARGIN_S:null)}`,title:plain.headline,body:body,facts:[['Maker can refund from',(()=>{const from=view.refundFrom??(Number.isFinite(t1)?t1:null),left=leftText(from,clock);return left?`${clockText(from)} · in ${left.replace(' left','')}`:clockText(from);})()],KEEP],next:plain.nextAction};
   case 'recovering':return {tone:'wait',kicker:'Refund in progress',title:plain.headline,body:body,facts:[KEEP],next:plain.nextAction};
   case 'stopped':return {tone:'wait',kicker:'Now',title:plain.headline,body:body,facts:[KEEP],next:plain.nextAction};
   default:return {tone:'wait',kicker:'Now',title:plain.headline,body:body,next:plain.nextAction};
  }
 };
 const refundPhase=(view:View)=>view.phase==='awaiting-refund'||view.phase==='recovering';
 const stopsFor=(view:View):Stop[]=>{
  const xmr=xmrText(view.record.quote.xmrAtomic),p=view.phase;
  if(refundPhase(view))return [{id:'send',label:`You sent ${xmr} XMR`,state:'done'},{id:'stop',label:p==='awaiting-refund'?'Claim deadline passed':'Swap did not finish',detail:'No SOL will arrive for this swap.',state:'stop'},{id:'refund',label:p==='recovering'?'Maker refunded the SOL lock':'Maker refunds the SOL lock',state:p==='recovering'?'done':'now'},{id:'ret',label:'Silo returns your XMR',state:p==='recovering'?'now':'next'},{id:'back',label:'XMR sent back to your Monero wallet',state:'next'}];
  const order=['waiting-maker','checking-lock','awaiting-xmr','confirming','claiming'],at=Math.max(0,order.indexOf(p));
  const st=(i:number):Stop['state']=>i<at?'done':i===at?'now':'next';
  return [{id:'offer',label:'Offer accepted',state:'done'},{id:'lock',label:at>1?'SOL locked · verified on Solana':at===1?'SOL lock found · checking it on Solana':'Maker locks the SOL',state:at<=1?'now':'done'},{id:'send',label:at>2?`You sent ${xmr} XMR`:`You send ${xmr} XMR`,state:st(2)},{id:'conf',label:at>3?`${atomicTargetConfirmations(view.record)} Monero confirmations`:'Monero confirmations',state:st(3)},{id:'claim',label:at===4?'Claiming your SOL':'SOL arrives at your Silo Solana address',state:st(4)}];
 };
 const recovery=(view:View)=>{const id=view.record.swapId,keys=view.recoveryKeys;if(!keys&&!refundPhase(view))return null;
  return <details className="sx-more sx-help"><summary><span>Need help with this swap?</span><span className="sx-more-k">Recover manually</span></summary><div className="sx-help-body"><p>If the automatic return does not finish, you can restore this swap&apos;s Monero keys in any Monero wallet. Anyone with these keys can take the XMR. Show them only on a device you trust.</p>
   {keys&&revealed[id]?<dl className="sx-keys"><dt>Address</dt><dd><code className="exposure-address">{keys.primaryAddress}</code></dd><dt>Private spend key</dt><dd><code className="exposure-address">{keys.privateSpendKey}</code></dd><dt>Private view key</dt><dd><code className="exposure-address">{keys.privateViewKey}</code></dd><dt>Restore height</dt><dd>{keys.restoreHeight}</dd></dl>
   :keys?<button type="button" onClick={()=>setRevealed(previous=>({...previous,[id]:true}))}>Show recovery keys</button>:<p>The keys appear here once the maker’s refund is seen on Solana.</p>}</div></details>;};
 const clear=(swapId:string)=>setViews(previous=>{const next={...previous};delete next[swapId];return next;});
 const swapView=(view:View)=>{
  const {record}=view,final=!atomicRecordActive(record),result=record.result??'',id8=record.swapId.slice(0,4).toUpperCase(),xmr=xmrText(record.quote.xmrAtomic),youGet=sol(atomicYouGetLamports(record.quote));
  if(final&&result==='sol-received')return <div className="sx-main" key={record.swapId} data-swap={record.swapId.slice(0,8)} aria-label="Swap result">
   <p className="sx-sum"><span className="sx-id">Swap {id8}</span></p>
   <div className="silo-inset sx-done" data-now-card><div className="silo-sent-mark" aria-hidden="true"><span><svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></div>
    <p className="sx-word" role="status">Received</p><p className="sx-done-k">Amount in your offer</p><p className="sx-done-amt">{youGet}<span className="sx-unit">SOL</span></p><p className="sx-done-t">at your Silo Solana address · for {xmr} XMR</p><p className="sx-fine">Activity shows what arrived.</p></div>
   <button type="button" className="silo-primary sx-go" data-primary onClick={()=>{location.hash='#wallets/sol';}}>See your SOL</button>
   <button type="button" className="sx-go" onClick={()=>{location.hash='#activity/sol';}}>View in Activity</button>
   <button type="button" className="sx-text" onClick={()=>clear(record.swapId)}>Start another swap</button></div>;
  if(final){const refunded=result==='xmr-recovered';return <div className="sx-main" key={record.swapId} data-swap={record.swapId.slice(0,8)} aria-label="Swap result">
   <p className="sx-sum"><span className="sx-id">Swap {id8}</span></p>
   <div className="silo-inset sx-done sx-ended" data-now-card><p className="sx-word" role="status">{refunded?'XMR sent back':'Nothing was sent'}</p><p className="sx-done-amt sx-x">{refunded?<span className="sx-approx">≈</span>:null}{xmr}<span className="sx-unit">XMR</span></p><p className="sx-done-t">{refunded?'to your Monero wallet, less one Monero network fee. It shows there after Monero confirmations.':'still in your Monero wallet'}</p><p className="sx-fine">{atomicForwardFinal(result).detail}</p></div>
   <button type="button" className="silo-primary sx-go" data-primary onClick={()=>{if(refunded)location.hash='#wallets/xmr';else clear(record.swapId);}}>{refunded?'See your XMR':'Get a new offer'}</button>
   {refunded&&<button type="button" className="sx-go" onClick={()=>{location.hash='#activity/xmr';}}>View in Activity</button>}</div>;}
  const now=nowFor(view),stops=stopsFor(view),stepAt=Math.max(1,stops.findIndex(stop=>stop.state==='now')+1),done=stops.filter(stop=>stop.state==='done'||stop.state==='stop').length;
  return <div className="sx-main" key={record.swapId} data-swap={record.swapId.slice(0,8)} aria-label="Swap progress">
   <p className="sx-sum"><span className="sx-id">Swap {id8}</span>{refundPhase(view)?<span className="sx-amounts"><span className="sx-x">{xmr} XMR</span> <span className="sx-mute">· no SOL for this swap</span></span>:<span className="sx-flow sx-amounts"><span className="sx-x">{xmr} XMR</span><span aria-label="to">→</span><span className="sx-s">{youGet} SOL</span></span>}</p>
   <div className="sx-strip"><span className="sx-segs" aria-hidden="true">{stops.map(stop=><i key={stop.id} data-state={stop.state}/>)}</span><span className="sx-strip-t">Step {stepAt} of {stops.length}</span></div>
   <div className={now.tone==='act'?'silo-window sx-now':'silo-inset sx-now'} data-zone={now.tone==='act'?'private':undefined} data-wait={now.tone==='wait'?'':undefined} aria-busy={now.tone==='wait'?true:undefined} data-tone={now.tone} data-now-card>
    {now.tone==='wait'&&<SiloWaitBar/>}
    <p className="sx-now-k">{now.kicker}</p><p className="sx-now-t" role="status">{now.tone==='wait'&&<SiloWaitDot/>}{now.title}</p>
    {now.meter!==undefined&&<SiloConfirmMeter className="sx-meter silo-wait-meter" value={now.meter} target={atomicTargetConfirmations(record)} label={`${now.meter} of ${atomicTargetConfirmations(record)} Monero confirmations`}/>}
    <p className="sx-now-b">{now.body}</p>
    {now.tone==='act'&&<button type="button" className="silo-primary sx-go" data-primary onClick={()=>{location.hash='#wallets/xmr';}}>Review in Monero wallet</button>}
    {view.resumedPhase&&view.resumedPhase===view.phase&&<p className="sx-now-n">Picked up where it left off. The deadline still applies.</p>}
    {now.notice&&<p className="sx-now-n">{now.notice}</p>}
    {view.notice&&<p className="sx-now-n">{view.notice}</p>}
    {now.facts?.length?<dl className="sx-facts">{now.facts.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>:null}
   </div>
   <p className="sx-next"><b>Next</b> {now.next}</p>
   <details className="sx-more sx-steps" open={wide||undefined}><summary><span>{done} of {stops.length} steps done</span><span className="sx-more-k">All steps</span></summary><ol className="sx-line" aria-label="Swap steps">{stops.map(stop=><li key={stop.id} data-state={stop.state}><span className="sx-dot" aria-hidden="true">{stop.state==='done'?'✓':stop.state==='stop'?'!':null}</span><span className="sx-step"><span className="sx-label">{stop.label}<span className="sx-vh">{stop.state==='done'?', done':stop.state==='now'?', now':stop.state==='stop'?', stopped':', next'}</span></span>{stop.detail&&<span className="sx-detail">{stop.detail}</span>}</span></li>)}</ol></details>
   {recovery(view)}
  </div>;
 };
 if(!enabled)return null;
 const shown=[...activeRecords.map(record=>views[record.swapId]??{record,phase:atomicIdlePhase(record),confirmations:null} as View),...finished.filter(view=>!activeRecords.some(record=>record.swapId===view.record.swapId))];
 const quoted=Boolean(quote&&quoteLive),expired=Boolean(quote&&!quoteLive),q=quote as SiloAtomicQuote;
 const spread=quoted?(q.spreadBps/100).toFixed(2).replace(/\.?0+$/,''):'';
 const spreadSol=quoted?sol(Math.round(Number(q.xmrAtomic)/1e12*q.solPerXmr*q.spreadBps/10000*1e9)):'';
 const source=quoted?sourceName(q.priceSource):null,gas=quoted&&Number.isSafeInteger(q.gasLamports)&&(q.gasLamports as number)>0?q.gasLamports as number:0;
 return <section id="silo-atomic" ref={root} className="exposure-panel sx" aria-labelledby="silo-atomic-heading" data-stage={shown.length?'active':quoted?'quote':expired?'expired':'start'}><h2 id="silo-atomic-heading" className="sx-vh">Swap XMR → SOL, no bridge (beta)</h2>
  {/* The iPhone app's line reads this panel's own form (display only; nothing on the web or Android listens). */}
  <SiloLineFeed dir="xmr-sol" entry={{on:enabled,amount,offer:quoteLive&&quote?{lamports:atomicYouGetLamports(quote),xmrAtomic:quote.xmrAtomic,solPerXmr:quote.solPerXmr,spreadBps:quote.spreadBps,expiresAt:quote.expiresAt}:null,expired:quote!==null&&!quoteLive,quoting,busy,solanaReady,walletReady,error,capXmr,active:activeRecords.length,
   done:finished.map(view=>({swapId:view.record.swapId,result:view.record.result??'',xmr:xmrText(view.record.quote.xmrAtomic),sol:sol(atomicYouGetLamports(view.record.quote))})),terms:TERMS}}
   onAmount={value=>{setAmount(value);setQuote(null);setError('');}} onQuote={()=>void getQuote()} onSwap={()=>void swap()} onClear={clear}/>
  {!bridge?<div className="sx-main"><div className="silo-inset sx-now sx-lockedbox" data-tone="warn"><p className="sx-now-k">Silo is locked</p><p className="sx-now-t">Unlock to continue a swap</p><p className="sx-now-b">A swap in progress is saved and waiting. Cancelling leaves Silo locked and pauses swap processing. Open your Monero wallet before the claim deadline so Silo can try the SOL claim. After the deadline, getting your XMR back needs the maker to return the SOL lock and reveal its key part; expiry alone does not return your XMR.</p><button type="button" className="silo-primary sx-go" data-primary onClick={()=>{location.hash='#wallets/xmr';}}>Unlock Monero wallet</button><p className="sx-now-n">Swap details stay encrypted in your wallet until you unlock, so Silo cannot show them here.</p></div></div>:<>
  {!solanaReady&&<p className="sx-notice" role="status">Open your Silo Solana wallet first. The SOL arrives there.</p>}
  {!walletReady&&<p className="sx-notice" role="status">Your Monero wallet is open but not ready to send yet (Wallets, then Monero). Saved swaps continue as soon as it is.</p>}
  {shown.length===0&&<div className="sx-main">
   <p className="sx-lead" data-line="what">{ATOMIC_DIRECTION_TEXT['xmr-sol'].lead}</p>
   <div className="sx-pair">
    <div className="silo-window sx-leg sx-input" data-zone="private"><div className="sx-leg-head"><span id="sx-amount-label">How much XMR do you want to send</span></div>
     <div className="sx-leg-row"><label className="sx-amount"><span className="sx-vh">How much XMR do you want to send</span><input inputMode="decimal" enterKeyHint="done" data-amount-pad="" data-decimals={12} data-symbol="XMR" placeholder="0" value={amount} size={Math.max(1,(amount||'0').length)} aria-describedby="sx-cap" disabled={busy||quoting} onChange={event=>{setAmount(event.target.value.trim());setQuote(null);setError('');}}/><span className="sx-unit" aria-hidden="true">XMR</span></label><SiloAssetIcon asset="xmr"/></div>
     <div className="sx-chips" role="group" aria-label="Quick amounts">{atomicChipAmounts(capXmr).map(value=><button key={value} type="button" className="sx-chip" data-on={amount===value?'':undefined} disabled={busy||quoting} onClick={()=>{setAmount(value);setQuote(null);setError('');}}>{value}</button>)}</div>
     <p id="sx-cap" className="sx-cap" data-line="cap" data-over={atomicOverCap(amount,capXmr)?'':undefined}>{capXmr?`Max ${capXmr} XMR per swap in the beta.`:'Small amounts only in the beta.'}</p></div>
    <div className={`sx-leg sx-get${quoted?' sx-quoted':''}`}><div className="sx-leg-head"><span>You get</span><span>{quoted?`After the ${spread}% maker spread`:'In your Silo Solana wallet'}</span></div>
     <div className="sx-leg-row">{quoted?<p className="sx-big" aria-label={`${sol(atomicYouGetLamports(q))} SOL`}>{sol(atomicYouGetLamports(q))}<span className="sx-unit">SOL</span></p>:<p className="sx-est">You will see the exact SOL amount in the offer.</p>}<SiloAssetIcon asset="sol"/></div></div>
    <p className="sx-rate">{quoted?<><span>Market 1 XMR ≈ <b>{atomicRateText(q.solPerXmr)} SOL</b></span><span className="sx-rate-t" role="timer" aria-label={`Offer valid for ${countdown(q.expiresAt-clock/1000)}`}>Valid {countdown(q.expiresAt-clock/1000)}</span></>:expired?<span role="status">Offer expired. Nothing was started.</span>:'Rate shown after you get an offer.'}</p>
    {quoted&&<p className="sx-rate sx-fee-line">{spread}% spread{gas?` + ${sol(gas)} SOL gas`:''}</p>}
   </div>
   {quoted?<button type="button" className="silo-primary sx-go" data-primary disabled={busy||!solanaReady||!walletReady} aria-busy={busy||undefined} data-confirm="slide" data-confirm-key={q.expiresAt} {...siloWhy([!busy&&!solanaReady,'Unlock Solana first.'],[!busy&&!walletReady,'Unlock Monero first.'])} onClick={()=>void swap()}>{busy?'Starting…':siloInApp()?'Slide to swap':'Start swap'}</button>
    :<button type="button" className="silo-primary sx-go" data-primary disabled={!amountValid||quoting||busy||!solanaReady||!walletReady} aria-busy={quoting||undefined} {...siloWhy([!quoting&&!busy&&!solanaReady,'Unlock Solana first.'],[!quoting&&!busy&&!walletReady,'Unlock Monero first.'],[!quoting&&!busy&&!amountValid,'Type an amount first.'])} onClick={()=>void getQuote()}>{quoting?'Getting offer…':expired?'Get a new offer':'Get offer'}</button>}
   <p className="sx-safety" data-line="safety"><b>Nothing leaves your wallet</b> until you confirm the XMR in your Monero wallet. After that, open Silo again before the claim deadline.</p>
   <p className="sx-note" data-line="note">{ATOMIC_DIRECTION_TEXT['xmr-sol'].note}</p>
   {error&&<p role="alert" className="exposure-error">{error}</p>}
   <details className="sx-more sx-how"><summary><span>How it works</span></summary><div className="sx-how-body">
    {quoted&&<section className="sx-terms sx-costs" aria-labelledby="sx-costs-h"><h3 id="sx-costs-h">What this offer costs</h3><dl className="sx-kv">
    <div className="is-key"><dt>You get about</dt><dd>{sol(atomicYouGetLamports(q))} SOL</dd></div>
    <div className="is-key"><dt>Maker spread</dt><dd>{spread}%<small>About {spreadSol} SOL, already taken off what you get.</small></dd></div>
    <div className="is-key"><dt>Network gas</dt><dd>{gas?`${sol(gas)} SOL`:'0.000005 SOL'}<small>{gas?`The claim costs 0.000005 SOL, paid from the maker’s ${sol(gas)} SOL fee allowance. The rest of the allowance is included in what you get.`:'The claim costs 0.000005 SOL.'}</small></dd></div>
    <div><dt>Market price</dt><dd>1 XMR ≈ {atomicRateText(q.solPerXmr)} SOL{source?`, from ${source}`:''}</dd></div>
    <div><dt>Monero network fee</dt><dd>Shown in your Monero wallet’s review, before you confirm.</dd></div>
    <div><dt>Service fee</dt><dd>{q.siloFeeBps?`${(q.siloFeeBps/100).toFixed(2)}% Silo fee, included in the spread above.`:'None besides the maker spread.'}</dd></div>
   </dl></section>}
    <p>{ATOMIC_DIRECTION_TEXT['xmr-sol'].line}</p>
    <p>Cancelling leaves Silo locked and pauses swap processing. Open your Monero wallet before the claim deadline so Silo can try the SOL claim. After the deadline, getting your XMR back needs the maker to return the SOL lock and reveal its key part; expiry alone does not return your XMR.</p>
    <ol className="sx-steplist"><li><b>The maker locks the SOL.</b> It waits on Solana for your XMR.</li><li><b>You send the XMR and confirm it.</b> You confirm in your Monero wallet. The maker cancels after about 30 minutes without it, and nothing is spent.</li><li><b>Keep Silo open until you confirm.</b> After that you can close it. The swap is saved, encrypted, in your wallet.</li><li><b>Open and unlock Silo before the claim deadline.</b> Silo then tries the SOL claim. Miss it and your XMR comes back only if the maker returns the SOL lock and reveals its key part.</li></ol>
    <dl className="sx-kv">{TERMS.slice(0,3).map(([term,text])=><div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl>
    <p className="sx-beta">{TERMS[3][1]}</p>
   </div></details>
  </div>}
  {shown.length>0&&error&&<p role="alert" className="exposure-error">{error}</p>}
  {shown.map(swapView)}
  </>}
 </section>;
}
