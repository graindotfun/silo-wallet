'use client';
import {useCallback,useEffect,useState,useSyncExternalStore} from 'react';
import {Check,ChevronRight,Smartphone,X} from 'lucide-react';
import {siloToast} from './silo-app-ui';
import {siloUnits} from '@/lib/silo/amounts.mjs';
import {shortAmount} from '@/lib/silo/app-history.mjs';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {SILO_OFFLINE} from '@/lib/silo/app-words.mjs';
import {siloUsd} from './silo-price';
import {keepLastLook,landedSince,landedSummary,landingNow,landingWords,readLastLook} from '@/lib/silo/landing.mjs';
import {allowLockScreen,findLockScreen,lockScreenAllowed,lockScreenRunning,lockScreenThere,refreshLockScreen,startLockScreen,stopLockScreen,subscribeLockScreen} from '@/lib/silo/lock-screen.mjs';
import type {SiloXmrHistoryRow} from './silo-overview';
// The twenty minutes (iPhone app, owner, 23 Dec 2026, idea 7): money that is here and cannot be spent yet. One screen says how long and why, one
// button keeps a countdown on the lock screen, and one card greets a person who comes back after it settled. Display only.

type Landing=ReturnType<typeof landingNow>[number];
const no=()=>false,yes=()=>true;
const inXmr=(atomic:string)=>shortAmount(`${siloUnits(atomic,12)} XMR`)!.replace(/ XMR$/,'');
const facts=(item:Landing|undefined)=>item?{done:item.confirmations??0,minutes:Math.max(1,item.etaMinutes??20)}:null;

/** What is settling now, and what settled since the last look. `ready` is true only when the wallet is open and its history is loaded. */
export function useSiloLanding(read:SiloXmrHistoryRow[]|null,open:boolean,checking:boolean,now:number){
 // A check clears the history until it is done. For that moment the last answer stays, so the screen does not blink; a failed or closed wallet keeps nothing.
 const [last,setLast]=useState<SiloXmrHistoryRow[]|null>(null),kept=open?read??(checking?last:null):null;if(kept!==last)setLast(kept);
 const rows=kept,ready=open&&rows!==null;
 const [since,setSince]=useState<number>(()=>readLastLook()??Date.now());
 const settling=ready?landingNow(rows):[],landed=ready?landedSummary(landedSince(rows,since,now)):null,next=facts(settling[0]),key=next?`${next.done}:${next.minutes}`:'';
 useEffect(()=>{void findLockScreen();},[]);
 const running=useSyncExternalStore(subscribeLockScreen,lockScreenRunning,no);
 // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is `next` by value; `rows` is a new answer from the wallet, also when the count is the same
 useEffect(()=>{if(ready&&running)void refreshLockScreen(next);},[ready,running,key,rows]);
 // The time of the last look is kept when the app goes away, and only if the wallet was really open: a locked Silo has shown nothing yet.
 useEffect(()=>{if(!ready)return;const keep=()=>keepLastLook(Date.now()),hidden=()=>{if(document.visibilityState==='hidden')keep();};
  addEventListener('silo-native-hide',keep);addEventListener('pagehide',keep);document.addEventListener('visibilitychange',hidden);
  return()=>{removeEventListener('silo-native-hide',keep);removeEventListener('pagehide',keep);document.removeEventListener('visibilitychange',hidden);};},[ready]);
 const seen=useCallback(()=>{const at=Date.now();keepLastLook(at);setSince(at);},[]);
 return {settling,landed,seen,known:ready};
}

function Dots({done,target,small=false}:{done:number;target:number;small?:boolean}){
 return <span className="silo-ld-dots" data-small={small||undefined} role="img" aria-label={`${done} of ${target} pages`}>{Array.from({length:target},(_,i)=><i key={i} data-state={i<done?'in':i===done?'now':undefined}/>)}</span>;
}

/** On the home, while something settles. */
export function SiloLandingCard({items,concealed,onOpen}:{items:Landing[];concealed:boolean;onOpen:(el:HTMLElement)=>void}){
 const first=items[0];if(!first)return null;const words=landingWords(first);
 return <button type="button" className="silo-ld-card" onClick={event=>onOpen(event.currentTarget)}><span><strong>{concealed?'Money is settling':`${inXmr(first.incoming)} XMR is settling`}</strong><small>{words.count} {words.left}{items.length>1?` ${items.length-1} more after it.`:''}</small><Dots small done={first.confirmations??0} target={first.target}/></span><ChevronRight size={20} aria-hidden="true"/></button>;
}

/** On the home, for a person who comes back after it settled. */
export function SiloLandedCard({landed,usd,concealed,offline,onSend,onSeen}:{landed:NonNullable<ReturnType<typeof landedSummary>>;usd:number|null;concealed:boolean;offline:boolean;onSend:()=>void;onSeen:()=>void}){
 return <section className="silo-ld-ready" aria-labelledby="silo-ld-ready-title"><div className="silo-ld-top"><h2 id="silo-ld-ready-title"><Check size={20} aria-hidden="true"/>ready to use</h2><button type="button" className="silo-icon-button" aria-label="Close" onClick={onSeen}><X size={20} aria-hidden="true"/></button></div>
  <p className="silo-ld-big">{concealed?<span className="silo-m-hidden" aria-label="Amount hidden"/>:inXmr(landed.atomic)}</p>
  <p className="silo-ld-sub">{concealed?'XMR':`XMR${usd!==null?`, about ${siloUsd(Number(landed.text)*usd)}`:''}`}</p><p className="silo-ld-note">{landed.line}</p>
  <button type="button" className="silo-ld-go" disabled={offline} {...siloWhy([offline,SILO_OFFLINE.why])} onClick={()=>{onSeen();onSend();}}>Send</button></section>;
}

function useLockScreen(){return {there:useSyncExternalStore(subscribeLockScreen,lockScreenThere,no),allowed:useSyncExternalStore(subscribeLockScreen,lockScreenAllowed,yes),running:useSyncExternalStore(subscribeLockScreen,lockScreenRunning,no)};}

/** The screen itself: `#activity/landing`. */
export function SiloLanding({items,usd,concealed,state,onHome,onRetry=null}:{items:Landing[];usd:number|null;concealed:boolean;state:'locked'|'offline'|'failed'|'busy'|'open';onHome:()=>void;onRetry?:(()=>unknown)|null}){
 const lock=useLockScreen(),[busy,setBusy]=useState(false),[trouble,setTrouble]=useState(''),first=items[0];
 if(!first)return <section className="silo-ld"><p className="silo-ld-note" role="status">{state==='busy'&&<i className="silo-m-spin" aria-hidden="true"/>}{state==='open'?'Nothing is settling. Everything that arrived is ready to use.':state==='busy'?'Monero is catching up. This can take a few minutes.':state==='offline'?'You\u2019re offline, so Silo cannot see what is settling. Money that was sent to you keeps settling without you.':state==='failed'?'Monero could not be checked just now, so Silo does not know what is settling. Your money is where it was.':'Open your Monero wallet to see what is settling.'}</p><div className="silo-ld-foot">{state==='failed'&&onRetry&&<button type="button" className="silo-ld-go" onClick={()=>void onRetry()}>Try again</button>}<button type="button" className={state==='failed'&&onRetry?'silo-ld-later':'silo-ld-go'} onClick={onHome}>Back to Home</button></div></section>;
 const words=landingWords(first);
 const keep=async()=>{setBusy(true);setTrouble('');const status=await startLockScreen(facts(first)!);setBusy(false);
  if(status==='on')siloToast('On your lock screen','ok');else setTrouble(status==='blocked'?'Live Activities are off for Silo. Turn them on in iPhone Settings, Silo.':status==='unsupported'?'This iPhone needs a newer iOS for this.':'That did not work. The time here is still right.');};
 return <section className="silo-ld" aria-label="Money that is settling">
  <div><p className="silo-ld-big">{concealed?<span className="silo-m-hidden" aria-label="Amount hidden"/>:inXmr(first.incoming)}</p><p className="silo-ld-sub">{concealed||usd===null?'XMR':`XMR, about ${siloUsd(Number(siloUnits(first.incoming,12))*usd)}`}</p></div>
  <Dots done={first.confirmations??0} target={first.target}/>
  <div><p className="silo-ld-count" role="status"><b>{words.count}</b> {words.left}</p><p className="silo-ld-note">{words.why}</p>
   {items.length>1&&<ul className="silo-ld-more">{items.slice(1,4).map(item=><li key={item.id}><span>{concealed?'Another payment':`${inXmr(item.incoming)} XMR`}</span><span>{item.confirmations??0} of {item.target}</span></li>)}</ul>}</div>
  <div className="silo-ld-foot">
   {lock.there&&lock.allowed&&(lock.running?<button type="button" className="silo-ld-go" data-on="" onClick={()=>void stopLockScreen()}><Check size={20} aria-hidden="true"/>On your lock screen. Take it off</button>
    :<button type="button" className="silo-ld-go" disabled={busy} aria-busy={busy||undefined} onClick={()=>void keep()}><Smartphone size={20} aria-hidden="true"/>Keep it on my lock screen</button>)}
   {trouble&&<p className="silo-ld-note" role="alert">{trouble}</p>}
   {lock.there&&lock.allowed&&!trouble&&<p className="silo-ld-fine">It shows a countdown, never the amount. Anyone who sees your phone can see it.</p>}
   <button type="button" className="silo-ld-later" onClick={onHome}>Close, check later</button></div>
 </section>;
}

/** In Settings, Face ID and lock: off means no button, and takes away a countdown that is already there. */
export function SiloLockScreenChoice(){
 const {there,allowed}=useLockScreen();if(!there)return null;
 return <section className="silo-offline-card silo-lock-note silo-ld-choice" aria-labelledby="silo-ld-choice"><div><h2 id="silo-ld-choice">Countdown on the lock screen</h2>
  <button type="button" role="switch" className="silo-switch" aria-checked={allowed} aria-labelledby="silo-ld-choice" aria-describedby="silo-ld-choice-help" onClick={()=>void allowLockScreen(!allowed)}><i aria-hidden="true"/></button></div>
  <p id="silo-ld-choice-help">Only when you ask for it, and never the amount. It says that money is settling and about when it is ready. Your phone counts the time by itself; no server is told.</p></section>;
}
