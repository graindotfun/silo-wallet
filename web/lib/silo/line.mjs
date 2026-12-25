// The line (owner, 23 Dec 2026, idea 4), iPhone app only: two fields, public and private, and one line between them. Dragging the line up
// turns Solana into Monero, dragging it down turns it back. This file is the arithmetic and the words of that screen and nothing else:
// it asks for no price, starts no swap, signs nothing. The offer, its checks and the swap belong to the two no-bridge panels.
import {reverseConfirmTime} from './atomic-reverse-return.mjs';
import {REVERSE_SCAN_FAILED_HEADLINE} from './atomic-reverse-terms.mjs';
import {siloUnits} from './amounts.mjs';

/** One step of the line: 0.001 XMR, the smallest quick amount the swap has always offered. */
export const LINE_STEP=1_000_000_000n;
/** Kept aside so a move never asks for the last coin: the swap's own deposit and fees on Solana, one network fee on Monero. */
export const LINE_SOL_KEEP=2_000_000,LINE_XMR_KEEP=500_000_000n;
/** An estimate only, until there is an offer: room for the spread and a price that moves. */
const ROOM=1.03,TRAVEL=[96,168];
const clamp=(value,low,high)=>Math.min(Math.max(value,low),high);
const big=value=>typeof value==='string'&&/^\d+$/.test(value)?BigInt(value):null;

/** Steps to the text the swap's amount field takes: 15 -> "0.015". */
export const lineAmount=steps=>siloUnits(String(BigInt(Math.abs(Math.trunc(steps)))*LINE_STEP),12);
/** An XMR text as atomic units, or null when it is not an amount. */
export function lineAtomic(text){const m=/^(\d{1,4})(?:\.(\d{1,12}))?$/.exec(String(text??''));return m?BigInt(m[1])*1_000_000_000_000n+BigInt((m[2]??'').padEnd(12,'0')):null;}

/** How far each way the line may go, in steps, and why it stops there. */
/** @param {{capXmr?:string|null,lamports?:string|number|null,spendable?:string|null,solPerXmr?:number|null,up?:boolean,down?:boolean}} o */
export function lineLimits({capXmr=null,lamports=null,spendable=null,solPerXmr=null,up=true,down=true}){
 const cap=lineAtomic(capXmr),most=cap===null?50:Number(cap/LINE_STEP),have=big(spendable),sol=lamports===null?null:Number(lamports);
 const side=(steps,why)=>({steps:Math.max(0,Math.min(steps,most)),why:steps<=0?why:steps<most?'all':'cap'});
 const covers=sol===null?0:sol<=LINE_SOL_KEEP?0:solPerXmr>0?Math.floor((sol-LINE_SOL_KEEP)/1e9/(solPerXmr*ROOM)*1000):most;
 const holds=have===null||have<=LINE_XMR_KEEP?0:Number((have-LINE_XMR_KEEP)/LINE_STEP);
 return {up:up?side(covers,sol===null?'wait':'empty'):{steps:0,why:'off'},down:down?side(holds,have===null?'wait':'empty'):{steps:0,why:'off'},cap:most};
}

/** The public part of everything, 0 to 1. Without a price, or with amounts hidden, the halves are equal: the line must not give a hidden amount away. */
/** @param {{sol?:number|null,xmr?:number|null,solPerXmr?:number|null,concealed?:boolean}} o */
export function lineShare({sol=null,xmr=null,solPerXmr=null,concealed=false}){
 if(concealed||sol===null||xmr===null||!(solPerXmr>0))return .5;
 const a=sol/solPerXmr,total=a+xmr;return total>0?a/total:.5;
}
/** Where the line rests in a box of this height. Both fields always keep room for their own words. */
export function lineRest(height,share){const top=clamp(height*.27,132,184),bottom=clamp(height*.34,168,232);return Math.round(top+Math.max(0,height-top-bottom)*clamp(share,0,1));}
/** Pixels for the whole allowed move. True to the fields when that can be aimed with a thumb, otherwise stretched or cut so it can. */
/** @param {{height:number,steps:number,total?:number|null,room:number}} o */
export function lineTravel({height,steps,total=null,room}){
 if(!steps)return 0;const real=total>0?height*.4*(steps/1000)/total:TRAVEL[1];return Math.min(clamp(real,TRAVEL[0],TRAVEL[1]),Math.max(64,room));
}
/** A finger that moved `dy` px (up is negative) to steps, with a soft end past the limit. Positive steps go private. */
export function lineDrag({dy,travelUp,travelDown,limits}){
 const up=dy<0,far=Math.abs(dy),side=up?limits.up:limits.down,travel=up?travelUp:travelDown;
 if(!side.steps)return {steps:0,shift:Math.sign(dy)*Math.min(far*.18,18),over:far>12};
 const over=far>travel+6,steps=clamp(Math.round(far/travel*side.steps),0,side.steps);
 return {steps:up?steps:-steps,shift:Math.sign(dy)*(over?travel+(far-travel)*.2:far),over};
}
export const lineShift=(steps,{travelUp,travelDown,limits})=>steps>0?-steps/limits.up.steps*travelUp:steps<0?-steps/limits.down.steps*travelDown:0;

/** What stops the line, in the words shown beside it. */
export function lineWhy(side,dir,capXmr){
 if(side.why==='cap')return `${capXmr??lineAmount(side.steps)} XMR at a time in the beta`;
 if(side.why==='off')return dir==='up'?'Turning Solana into Monero is not on in this version':'Turning Monero into Solana is not on in this version';
 if(side.why==='wait')return dir==='up'?'Your Solana balance is not loaded yet':'Your Monero is still syncing';
 if(side.why==='all')return dir==='up'?'That is all your Solana can cover':'That is all the Monero you can move now';
 return dir==='up'?'Add some Solana first':'No Monero is ready to move yet';
}

const LOCKING=['waiting-maker','setup','locking'],REFUND_UP=['refunding'],REFUND_DOWN=['awaiting-refund','recovering','stopped'];
/** Whether a swap in progress has left its usual path. */
export const lineTrouble=item=>item.dir==='sol-xmr'?REFUND_UP.includes(item.phase)||item.stage==='refund':REFUND_DOWN.includes(item.phase);
/** Silo could not read the Monero network for this swap: it does not know whether the Monero came, so no screen may say that it did. */
export const lineUnchecked=item=>item.dir==='sol-xmr'&&(item.phase==='xmr-check-failed'||item.phase==='xmr-confirming'&&item.scanFailed===true);
/** A SOL amount cut to five places for reading; the full record keeps every digit. */
export const lineShort=text=>String(text).replace(/(\.\d{5})\d+$/,'$1');
/** One short line for the strip that lies on the line while money is on its way. */
export function lineMoving(item){
 if(item.dir==='sol-xmr')return lineTrouble(item)?`Bringing ${lineShort(item.sol)} SOL back`:LOCKING.includes(item.phase)?`Keep Silo open, locking ${lineShort(item.sol)} SOL`:lineUnchecked(item)?REVERSE_SCAN_FAILED_HEADLINE:`${item.xmr} XMR going private`;
 if(item.phase==='awaiting-xmr')return `Your turn: confirm ${item.xmr} XMR`;
 return lineTrouble(item)?`Bringing ${item.xmr} XMR back`:`${item.xmr} XMR going public`;
}
/** The way the money goes, step by step. `state` is done, now or next; exactly one is now. Words follow the swap's own phases.
 * @param {any} item @returns {{text:string,small:string|null,state:string}[]} */
export function lineSteps(item){
 const target=item.confirmTarget>0?item.confirmTarget:10,count=typeof item.confirmations==='number'?`, ${Math.min(item.confirmations,target)} of ${target}`:'';
 const make=(at,rows)=>rows.map(([done,now,next,small],i)=>({text:i<at?done:i===at?now:next,small:i===at?small:null,state:i<at?'done':i===at?'now':'next'}));
 if(item.dir==='sol-xmr'){
  if(lineTrouble(item))return make(1,[['The swap stopped'],['','Silo is trying to bring your SOL back','','Keep Silo open and unlocked.']]);
  const unchecked=lineUnchecked(item),told=item.phase==='await-claim',at=LOCKING.includes(item.phase)?0:item.phase==='awaiting-maker-xmr'||unchecked?1:item.phase==='xmr-confirming'?2:['sweeping','sent','received'].includes(item.phase)?4:3;
  return make(at,[[`${lineShort(item.sol)} SOL is locked for this swap`,`Locking ${lineShort(item.sol)} SOL for this swap`,'','Keep Silo open until this step is done.'],
   ['The other side sent the Monero',unchecked?REVERSE_SCAN_FAILED_HEADLINE:'The other side sends the Monero','The other side sends the Monero',unchecked?'So it cannot tell whether your Monero has arrived. It keeps trying, and nothing is confirmed to the other side until it has seen it.':'Usually within minutes. It can take longer.'],
   ['The Monero settled',`Monero is settling${count}`,'Monero settles','Usually about 20 minutes. It can take longer.'],
   ['The other side took the SOL',told?'Waiting for the other side to take the SOL':'Telling the swap that your Monero is here','The other side takes the SOL',told?'Only then can Silo collect your Monero. Usually minutes, but it can take hours.':'Then the other side can take the SOL, and Silo can collect your Monero.'],
   ['','Moving it into your wallet','Yours, in private','Silo does this while it is open and unlocked.']]);
 }
 if(lineTrouble(item))return make(1,[['The swap stopped'],['',item.phase==='recovering'?'Returning your XMR':'Waiting for the other side to undo its part','',item.phase==='recovering'?'Keep Silo open with Monero unlocked.':'Your XMR comes back only after that.']]);
 const at=['waiting-maker','checking-lock'].includes(item.phase)?0:item.phase==='awaiting-xmr'?1:item.phase==='confirming'?2:3;
 return make(at,[['The other side locked its SOL','The other side locks its SOL','','Nothing has left your wallet.'],
  [`You sent ${item.xmr} XMR`,`You confirm ${item.xmr} XMR`,`You confirm ${item.xmr} XMR`,'Nothing is sent until you do.'],
  ['The Monero settled',`Monero is settling${count}`,'Monero settles','Usually about 20 minutes. It can take longer.'],
  ['',`Collecting ${lineShort(item.sol)} SOL`,`${lineShort(item.sol)} SOL in your wallet`,'Silo does this while it is open and unlocked.']]);
}

const hm=(seconds,now)=>{const d=new Date(seconds*1000),t=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false});return d.toDateString()===now.toDateString()?t:`${t}, ${d.toLocaleDateString([],{day:'numeric',month:'short'})}`;};
/** The one time that matters now, from the swap's own record. Null when there is none, or when it has passed. */
export function lineDeadline(item,now=new Date()){
 const at=now.getTime()/1000,ahead=value=>typeof value==='number'&&Number.isFinite(value)&&value>at;
 if(lineTrouble(item))return null;
 if(item.dir==='sol-xmr'){
  // The confirmation went out and has not been seen on Solana yet: the same latest time as in the full record.
  if(item.stage==='pending'){const last=reverseConfirmTime({stage:'pending',canLeave:true,confirmBy:item.confirmBy??null,returnBy:null,late:false,claimed:false},{now});
   return last.kind?{title:`Keep Silo open, or open it before ${last.text}`,text:'Silo sent your confirmation and has not seen it land yet. While it is open and unlocked it can send it again.'}:null;}
  if(item.stage!=='confirm')return null;
  const time=reverseConfirmTime({stage:'confirm',canLeave:true,confirmBy:item.confirmBy??null,returnBy:item.returnBy??null,late:false,claimed:false},{now});
  if(!time.kind)return null;
  return {title:time.kind==='comeBack'?`Come back by ${time.text}`:`Open Silo now, before ${time.text}`,text:'Silo finishes the swap when you open and unlock it. If nobody does, the other side cannot take your SOL, and bringing it back can take hours.'};
 }
 if(item.phase==='awaiting-xmr')return ahead(item.sendBy)?{title:`Confirm before ${hm(item.sendBy,now)}`,text:'After that the other side cancels and nothing is spent. Do not send it later.'}:null;
 return ahead(item.claimBy)?{title:`Come back before ${hm(item.claimBy,now)}`,text:'Silo collects the SOL when you open and unlock it. After that time your XMR comes back only if the other side undoes its part.'}:null;
}

/** What a finished swap says, once. `good` is the only one that gets a check. */
export function lineFinished({dir,result,xmr,sol}){
 if(result==='xmr-received')return {good:true,title:`${xmr} XMR is yours, in private`,text:'Less one network fee. Spendable after 10 confirmations.',see:'xmr'};
 if(result==='sol-received')return {good:true,title:`${lineShort(sol)} SOL arrived`,text:'It is in your Solana wallet. That side is public.',see:'sol'};
 if(result==='sol-refunded')return {good:false,title:'Your SOL came back',text:'The swap did not finish. No Monero arrived for it.',see:'sol'};
 if(result==='xmr-recovered')return {good:false,title:'Your XMR came back',text:'The swap did not finish. It shows in your Monero wallet after confirmations, less one network fee.',see:'xmr'};
 return {good:false,title:'Nothing was moved',text:dir==='sol-xmr'?'The swap stopped before any SOL was locked.':'The swap stopped before any XMR was sent.',see:null};
}

/** The offer in the sheet: what leaves, what arrives and what it costs, from the panel's own quote. `short` is set when the wallet cannot cover it. */
/** @param {{dir:string,offer:{lamports:number,spreadBps:number}|null,lamports?:string|number|null,extraLamports?:number}} o */
export function lineOffer({dir,offer,lamports=null,extraLamports=0}){
 if(!offer)return null;const need=offer.lamports+extraLamports;
 return {sol:siloUnits(String(offer.lamports),9),spread:(offer.spreadBps/100).toFixed(2).replace(/\.?0+$/,''),
  short:dir==='sol-xmr'&&lamports!==null&&Number(lamports)<need?`This needs ${siloUnits(String(need),9)} SOL with its deposit and fees. You have ${siloUnits(String(lamports),9)}.`:null};
}
