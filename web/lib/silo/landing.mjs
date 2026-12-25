// The twenty minutes (iPhone app, owner, 23 Dec 2026, idea 7): Monero that has arrived and cannot be spent yet. Pure functions over history rows
// the open wallet already holds. Nothing here touches the network, and nothing about an amount, an address or a payment is ever stored.
import {siloUnits} from './amounts.mjs';
import {siloClock} from './app-words.mjs';
import {xmrPendingIncoming,XMR_BLOCK_MINUTES,XMR_CONFIRMATION_TARGET} from './xmr-confirmations.mjs';

const MINUTE=60_000,WEEK=7*24*60*MINUTE;
const atomic=value=>/^[1-9][0-9]*$/.test(String(value??''))?BigInt(value):null;
/** Payments still settling, the one that will be ready first on top. @param {any[]|null|undefined} rows */
export const landingNow=rows=>xmrPendingIncoming(rows??[]).sort((a,b)=>(b.confirmations??0)-(a.confirmations??0));
/** @param {{confirmations:number|null,target:number,etaMinutes:number|null}} item */
export function landingWords({confirmations,target,etaMinutes}){
 const minutes=etaMinutes??target*XMR_BLOCK_MINUTES;
 return {count:`${confirmations??0} of ${target}.`,left:`About ${minutes} minutes left.`,
  why:!confirmations?'It has been seen, and waits for its first page. Monero adds a page every two minutes or so. After ten, the money is ready to use. It can take longer.'
   :'Monero adds a page every two minutes or so. After ten, the money is ready to use. That\u2019s the network, not your phone. It can take longer.'};
}
/** Payments that became spendable after `since`. The wallet knows when a payment arrived; when its tenth page came is worked out, so it is always "about".
 * @param {any[]|null|undefined} rows @param {number} since @param {number} [now] */
export function landedSince(rows,since,now=Date.now()){
 const out=[];
 for(const row of rows??[]){
  const amount=atomic(row?.incoming);if(!row||row.selfTransfer||amount===null||row.status!=='confirmed'||!(row.confirmations>=XMR_CONFIRMATION_TARGET))continue;
  if(row.outgoing!==null&&row.outgoing!==undefined&&row.outgoing!=='0')continue;
  const at=Number.isSafeInteger(row.timestamp)&&row.timestamp>0?row.timestamp*1000:null;if(at===null||at>now||now-at>WEEK)continue;
  const ready=Math.min(now,at+(XMR_CONFIRMATION_TARGET-1)*XMR_BLOCK_MINUTES*MINUTE);if(ready<=since)continue;
  out.push({id:row.id,atomic:amount.toString(),at,ready});
 }
 return out.sort((a,b)=>b.ready-a.ready);
}
/** One card for all of them. @param {{atomic:string,at:number,ready:number}[]} landed */
export function landedSummary(landed){
 if(!landed.length)return null;const total=landed.reduce((sum,item)=>sum+BigInt(item.atomic),0n).toString(),last=landed[0];
 return {atomic:total,text:siloUnits(total,12),line:landed.length===1?`Arrived ${siloClock(last.at)}, settled about ${siloClock(last.ready)}.`:`${landed.length} payments, the last one settled about ${siloClock(last.ready)}.`};
}

// The only thing kept between visits: the time of the last look. No amount, no address, no payment.
const SEEN='silo-app-last-look';
/** @param {Pick<Storage,'getItem'>|undefined} [store] */
export function readLastLook(store=globalThis.localStorage){try{const at=Number(store?.getItem(SEEN));return Number.isSafeInteger(at)&&at>0?at:null;}catch{return null;}}
/** @param {number} at @param {Pick<Storage,'setItem'>|undefined} [store] */
export function keepLastLook(at,store=globalThis.localStorage){try{store?.setItem(SEEN,String(at));}catch{/* a private window keeps nothing */}}
