// "what happened" in the iPhone app (owner, 23 Dec 2026): Received or Sent, the amount with its unit, a date people read.
// Pure functions over rows the wallet already holds: no network, no storage. A direction is named only when the row proves it;
// otherwise the row says a plain, true thing ("Balance up", "Other activity") and the details sheet holds the rest.
import {siloUnits} from './amounts.mjs';
import {moneroItems,solanaItems} from './activity-feed.mjs';
import {siloWhen} from './when.mjs';
import {xmrConfirmationState,xmrEtaText} from './xmr-confirmations.mjs';

const USDC=new Set(['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v','4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU']);// mainnet, devnet (Circle)
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const amountOf=raw=>typeof raw==='string'&&/^-?[0-9]+$/.test(raw)&&!/^-?0+$/.test(raw)?raw:null;
const signed=(raw,places,unit)=>`${raw.startsWith('-')?'−':'+'}${siloUnits(raw.replace(/^-/,''),places)} ${unit}`;

/** "Today", "Yesterday", "Dec 17", "Dec 17, 2025" on the person's own calendar. */
export function siloDay(ms,now=Date.now()){
 if(typeof ms!=='number'||!Number.isFinite(ms))return 'Date not known';
 const start=value=>{const d=new Date(value);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;},delta=start(now)-start(ms);
 if(delta===0)return 'Today';if(delta===1)return 'Yesterday';
 return new Date(ms).toLocaleDateString('en-US',{month:'short',day:'numeric',...(new Date(ms).getFullYear()===new Date(now).getFullYear()?{}:{year:'numeric'})});
}
/** A row has room for about seven digits: longer amounts are cut, never rounded up, and marked. The details show every digit. */
export function shortAmount(value){
 const match=/^([−+]?)(\d+)\.(\d+)( .+)$/.exec(value??'');if(!match)return value??null;
 const [,sign,whole,part,unit]=match;if(part==='0')return `${sign}${whole}${unit}`;
 const keep=Math.max(2,7-whole.length);if(part.length<=keep)return value;
 const cut=part.slice(0,keep);
 if(whole==='0'&&/^0*$/.test(cut))return `${sign}<0.${'0'.repeat(keep-1)}1${unit}`;
 return `${sign}${whole}.${cut}…${unit}`;
}
/** One classic-token transfer whose direction and amount agree with the wallet's own balance change, or null. */
function provenToken(row){
 const only=row.transfers?.length===1?row.transfers[0]:null,delta=row.tokenDeltas?.length===1?row.tokenDeltas[0]:null;
 if(row.status!=='finalized'||row.classification!=='transfer'||only?.asset!=='token'||!delta||delta.programId!==TOKEN||delta.mint!==only.mint)return null;
 if(only.direction!=='sent'&&only.direction!=='received'||!amountOf(only.amountRaw))return null;
 return delta.netRaw===(only.direction==='sent'?'-':'')+only.amountRaw?{direction:only.direction,mint:only.mint,decimals:only.decimals,raw:delta.netRaw}:null;
}
function solanaRows(page,now){
 const byId=new Map((page?.rows??[]).map(row=>[row.signature,row]));
 return solanaItems(page).map(item=>{
  const row=byId.get(item.id),token=provenToken(row),net=amountOf(row.nativeNetRaw),self=row.status==='finalized'&&row.transfers?.length===1&&row.transfers[0].direction==='self';
  let title,value=null,why=null;
  if(row.status==='failed')title='Did not go through';
  else if(row.status!=='finalized'){title='Not checked yet';why='Silo could not read the details of this transaction. Refresh Activity to try again.';}
  else if(item.type==='swap'){title='Swap';why='A swap program was used. Silo did not check what was swapped.';}
  else if(item.type==='sent'||item.type==='received'){title=item.type==='sent'?'Sent':'Received';value=item.value;}
  else if(token){title=token.direction==='sent'?'Sent':'Received';value=USDC.has(token.mint)?signed(token.raw,token.decimals,'USDC'):null;if(!value)why='A token Silo does not know by name. Anyone can make a token, so check it before you trust it.';}
  else if(self)title='Moved within this wallet';
  else if(item.neutral==='fee'){title='Network fee';value=signed(row.nativeNetRaw,9,'SOL');}
  else if(item.neutral==='token'){title='Token activity';why='Silo cannot tell for certain whether tokens came in or went out.';}
  else if(net&&!row.tokenDeltas?.length){title=net.startsWith('-')?'Balance down':'Balance up';value=signed(net,9,'SOL');why='Several things happened in one transaction, so Silo shows only how your SOL changed.';}
  else{title='Other activity';why='Silo cannot tell for certain what this transaction did.';}
  const facts=[];
  if(value)facts.push(['Amount',value]);
  if(token&&!value)facts.push(['Amount',signed(token.raw,token.decimals,'tokens')]);
  if(token)facts.push(['Token address',token.mint]);
  facts.push(['When',item.when===null?'Not recorded':siloWhen(item.when)],['Status',row.status==='finalized'?'Done':row.status==='failed'?'Failed':'Details not loaded']);
  if(row.ownerPaidFee===true&&amountOf(row.networkFeeRaw)&&item.neutral!=='fee')facts.push(['Network fee',`${siloUnits(row.networkFeeRaw,9)} SOL`]);
  if(net&&signed(net,9,'SOL')!==value)facts.push(['SOL balance change',signed(net,9,'SOL')]);
  facts.push(['Network',page.network==='devnet'?'Solana devnet (test)':'Solana'],['Who can see it','Anyone. Solana is public.']);
  return {id:item.id,network:'sol',title,value,unknownToken:Boolean(token&&!value),when:item.when,day:siloDay(item.when,now),state:item.state,
   note:row.status==='failed'?'Failed':row.status==='finalized'?null:'Details not loaded',why,facts,href:item.href};
 });
}
function moneroRows(rows,test,now){
 return moneroItems(rows,12,now).map((item,index)=>{
  const row=rows[index],problem=item.problem,step=xmrConfirmationState({confirmations:row.confirmations}),exact=Number.isSafeInteger(row.timestamp)&&row.timestamp>0;
  const title=problem==='failed'?'May not have gone through':problem==='expired'?'Expired':item.kind==='self'?'Moved within this wallet':item.kind==='delta'?(row.balanceDelta.startsWith('-')?'Balance down':'Balance up'):item.kind==='out'?'Sent':'Received';
  const eta=xmrEtaText(step.etaMinutes),waiting=!problem&&step.state!=='ready',day=item.when===null?'Date not known':`${exact?'':'About '}${siloDay(item.when,now)}`;
  const note=problem?'Check again':!waiting?null:step.state==='unchecked'?'Not confirmed yet':`${item.kind==='in'?'Arriving':'Confirming'}${eta?`, ${eta} left`:''}`;
  const facts=[[item.kind==='self'?'Fee':'Amount',item.value],['When',item.when===null?'Not recorded':exact?siloWhen(item.when):day],
   ['Status',problem==='failed'?'The node reported it as failed':problem==='expired'?'The node reported it as expired':step.state==='unchecked'?'Not confirmed yet':step.state==='ready'?'Done':`${step.confirmations} of ${step.target} confirmations`]];
  if(item.kind!=='self'&&amountOf(row.fee))facts.push(['Network fee',`${siloUnits(row.fee,12)} XMR`]);
  facts.push(['Network',test?'Monero stagenet (test)':'Monero'],['Who can see it','Not the public. Monero hides it.']);
  return {id:item.id,network:'xmr',title,value:item.value,unknownToken:false,when:item.when,day,state:item.state,note,
   why:problem?'Do not send it again yet. Sync Monero and look here first.':null,facts,href:null};
 });
}
/** Swaps saved on this phone (activity-feed.mjs swapItems). The same swap read from the network gives way to the saved one, which names its two sides. */
function swapRows(items,now){
 return items.map(item=>({id:item.id,network:'sol',title:item.swapState==='failed'?'Swap did not go through':'Swap',value:null,unknownToken:false,when:item.when,day:siloDay(item.when,now),state:item.state,
  note:item.swapState==='failed'?'Failed':item.swapState==='in-progress'?'Not finished yet':item.swapState==='started'?'Not checked yet':item.pair,
  why:item.swapState==='started'?'This swap was started on this phone. Silo has not checked how it ended.':null,
  facts:[['Swap',item.pair],['When',item.when===null?'Not recorded':siloWhen(item.when)],['Status',item.swapState==='failed'?'Failed':item.swapState==='finalized'?'Done':item.swapState==='in-progress'?'Not finished yet':'Not checked yet'],['Network','Solana'],['Who can see it','Anyone. Solana is public.']],href:item.href}));
}
/** The Activity page's two choices, read from the words on the row, so a row that says Received is always under Received. */
export function filterAppHistory(rows,{chain='all',type='all'}={}){
 const says={sent:/^Sent$/,received:/^Received$/,swap:/^Swap/}[type];
 return rows.filter(row=>(chain==='all'||row.network===chain)&&(!says||says.test(row.title)));
}
/** Newest first; rows without a time last. `moneroAt` is when the Monero list was read: estimated times count back from it.
 * @param {{page?:any,monero?:any[]|null,test?:boolean,now?:number,moneroAt?:number,swaps?:any[]}} [input]
 * @returns {{id:string,network:string,title:string,value:string|null,unknownToken:boolean,when:number|null,day:string,state:string,note:string|null,why:string|null,facts:string[][],href:string|null}[]} */
export function siloAppHistory({page=null,monero=null,test=false,now=Date.now(),moneroAt=now,swaps=[]}={}){
 const saved=swapRows(swaps,now),named=new Set(saved.map(row=>row.id)),read=solanaRows(page,now);
 for(const row of saved){const seen=read.find(other=>other.id===row.id);if(seen?.when!=null){row.when=seen.when;row.day=seen.day;}}
 return [...saved,...read.filter(row=>!named.has(row.id)),...(monero?moneroRows(monero,test,moneroAt):[])].map((row,index)=>({row,index})).sort((a,b)=>(b.row.when??-1)-(a.row.when??-1)||a.index-b.index).map(({row})=>row);
}
