import {firstNames} from './first-run.mjs';
/** "If I lose this phone" (iPhone app, owner, 24 Dec 2026, idea 8): what Silo has really seen of the backup file, and when. Pure: it holds no key and never
 * opens a file. The wallets' own backup check says whether a file opened; here only its day and its answer are kept (no name, address or passphrase). */
const CHECKS='grain-silo-file-check:v1';
/** The wallets whose file the practice can open and compare. Others are said to be left out. */
export const LOST_CHECKED=Object.freeze(['solana','xmr']);
const OLD_MS=90*86_400_000;
/** {solana?:{at,ok},xmr?:{at,ok}}: `ok` false means the file opened and holds this wallet, but the wallet changed since.
 * @returns {Record<string,{at:number,ok:boolean}>} */
export function readFileChecks(storage){
 try{const data=JSON.parse(storage?.getItem(CHECKS)??'null');/** @type {Record<string,{at:number,ok:boolean}>} */const out={};
  for(const zone of [...LOST_CHECKED,'evm','btc']){const row=data?.[zone];if(row&&Number.isSafeInteger(row.at)&&row.at>0&&typeof row.ok==='boolean')out[zone]={at:row.at,ok:row.ok};}return out;}catch{return {};}
}
export function recordFileCheck(storage,zone,verdict,now=Date.now()){
 if(verdict!=='ok'&&verdict!=='older')return false;
 try{storage.setItem(CHECKS,JSON.stringify({...readFileChecks(storage),[zone]:{at:now,ok:verdict==='ok'}}));return true;}catch{return false;}
}
/** A removed or a newly made wallet: what was seen of the file of the one before it says nothing about this one. */
export function forgetFileChecks(storage,zone){try{const {[zone]:gone,...rest}=readFileChecks(storage);if(gone)storage.setItem(CHECKS,JSON.stringify(rest));}catch{/* storage refused: nothing was kept either */}}
const list=items=>items.length<2?items.join(''):`${items.slice(0,-1).join(', ')} and ${items.at(-1)}`;
const people=n=>`${n} ${n===1?'person':'people'}`;
/** Everything the screen says. `wallets`: kinds on this phone. `saved`: the last file saved here ({at,last?,people?}) or null. `due`: a wallet with no proven
 * backup. `contacts`: the saved people. `day`: how a time is written. Nothing is claimed that was not seen.
 * @param {{wallets:string[],saved:{zones:string[],at:number,last?:string[],people?:boolean,from?:number}|null,checks:Record<string,{at:number,ok:boolean}>,due:boolean,contacts?:{createdAt:number}[],day:(at:number)=>string,now?:number,silosAt?:number,swapAt?:number|null}} input
 * `swapAt`: when a running swap last changed, 0 when none is running, null when Silo cannot know because Monero is locked. */
export function phoneLost({wallets,saved,checks,due,contacts=[],day,now=Date.now(),silosAt=0,swapAt=0}){
 const here=wallets.filter(zone=>LOST_CHECKED.includes(zone)),apart=wallets.filter(zone=>!LOST_CHECKED.includes(zone)),inFile=saved?.last??saved?.zones??null;
 const seen=here.map(zone=>checks[zone]).filter(Boolean),all=here.length>0&&seen.length===here.length,checkedAt=all?Math.min(...seen.map(row=>row.at)):null;
 const missing=inFile?wallets.filter(zone=>!inFile.includes(zone)):[],behind=here.filter(zone=>checks[zone]&&!checks[zone].ok&&(!saved?.at||checks[zone].at>saved.at));
 const madeAt=saved?.at?saved.from??saved.at:0;// what changed while the file was being made may not be in it
 const newPeople=!saved?.at||!contacts.length?0:saved.people===false?contacts.length:contacts.filter(row=>row.createdAt>madeAt).length;
 const newSilos=Boolean(saved?.at)&&silosAt>madeAt,newer=[newPeople?`${people(newPeople)} you saved`:'',newSilos?'your latest silo changes':''].filter(Boolean);
 // The swap's own keys are in the wallet's record, not in the recovery words: an older file cannot finish or refund it.
 const seenFile=madeAt||(checkedAt??0),swap=wallets.includes('xmr')&&Boolean(swapAt)&&seenFile>0&&swapAt>seenFile,unseen=wallets.includes('xmr')&&swapAt===null;
 const untried=Boolean(saved?.at)&&(checkedAt===null||checkedAt<saved.at);
 const kind=!wallets.length?'empty':due||(!saved&&!all&&seen.length>0)?'unsaved':missing.length?'missing':behind.length?'behind':swap?'swap':untried?'untried':checkedAt===null?'undated':newer.length?'people':now-checkedAt>OLD_MS?'old':'good';
 const names=firstNames(here),when=checkedAt===null?'':day(checkedAt);
 const card={
  empty:['nothing to lose yet','Make a wallet first. Then this page tells you what would bring it back.'],
  unsaved:['save your file first','Without a file, losing this phone means losing the money. It takes a minute.'],
  missing:['not everything is in it',`${firstNames(missing)} is not in your last file. Save a new one.`],
  behind:['your file is behind',`It opened, and ${firstNames(behind)} has changed since it was saved. Save a new one.`],
  swap:['a swap is still running','Your last file was saved before the latest step of this swap. Save a new one, and keep this phone until the swap ends.'],
  untried:['now see if it opens',checkedAt===null?'You saved a file. Silo has not seen it open yet.':`Your newest file has not been opened yet. The one before it opened ${when}.`],
  undated:['no file on record','Silo has not seen a file of this backup open. Save one now, or practise with the one you have.'],
  people:['your file opens',`Opened for real ${when}. ${list(newer).replace(/^y/,'Y')} ${newer.length===1&&newPeople===1?'is':'are'} not in it.`],
  old:['time to try again',`Your file last opened ${when}. Can you still find it, and the passphrase?`],
  good:['your file opens',`Opened for real ${when}. With your passphrase it brings back ${names}.`],
 }[kind];
 const save=['unsaved','undated','missing','behind','swap','people'].includes(kind);
 const row={empty:'Your backup file and passphrase',unsaved:'Not saved yet',missing:'Your last file does not have everything',behind:'Your file is behind',swap:'A running swap is not in your file',untried:saved?.at?`Saved ${day(saved.at)}, not opened yet`:'',undated:'No file on record'}[kind]??`Your file opened ${when}`;
 return {kind,row,title:card[0],line:card[1],action:kind==='empty'?null:save?'save':'practise',ok:(kind==='good'||kind==='people')&&!unseen,// no check mark while a locked Monero may hold a running swap
  facts:kind==='empty'?[]:[
   {id:'file',title:'Your file',line:saved?.at?(inFile?.length?`${firstNames(inFile)}, saved ${day(saved.at)}`:`Saved ${day(saved.at)}`):checkedAt!==null?`Opened on this phone ${when}`:due?'Not saved yet':'No record of one',ok:Boolean(saved?.at||checkedAt!==null)&&!missing.length},
   {id:'pass',title:'Your passphrase',line:checkedAt===null?'Not tried with a file yet':untried?`Opened an earlier file ${when}`:`Opened the file ${when}`,ok:checkedAt!==null&&!untried},
   {id:'since',title:'Since then',line:kind==='unsaved'?'Nothing is saved yet':missing.length?`${firstNames(missing)} is not in the file`:behind.length?`${firstNames(behind)} has changed`:swap?'A running swap is not in the file':newer.length?`${list([newPeople?people(newPeople):'',newSilos?'silo changes':''].filter(Boolean)).replace(/^s/,'S')} not in the file`:unseen?'Open Monero to see if anything changed':'No new wallets or people',ok:kind!=='unsaved'&&!missing.length&&!behind.length&&!swap&&!unseen&&!newer.length},
  ],apart:apart.length?`${firstNames(apart)}: check it from its own page. The practice does not open it.`:''};
}
/** The words of the practice when a file does not pass. The wallets are open and nothing changes, so each one says so. */
export function lostTryWords(verdict){
 if(verdict==='passphrase')return {title:'that didn\u2019t open it',say:'The file did not open with this passphrase. Nothing is lost: this phone still has everything.',hint:'Check capitals and spaces. Tap Show to see what you type.',again:'passphrase'};
 if(verdict==='missing')return {title:'something is missing',say:'This file does not hold every wallet on this phone. Try another file, or save a new one.',hint:'',again:'file'};
 if(verdict==='different')return {title:'another wallet\u2019s file',say:'This file opens, but it holds a different wallet. Look for another file, or save a new one.',hint:'',again:'file'};
 if(verdict==='busy')return {title:'one more moment',say:'A wallet is still working. Try again in a minute.',hint:'',again:'passphrase'};
 return {title:'not a silo file',say:'That file is not a Silo backup. Look for another one, or save a new one.',hint:'',again:'file'};
}
/** What a file that opened brings back. `older`: wallets that changed since. `locked`: wallets that were not open, so not compared.
 * @param {{back:string[],older:string[],locked:string[],people:number}} input */
export function lostResultWords({back,older,locked,people:count}){
 return {title:older.length?'it opens, but it\u2019s behind':'there it is',
  say:older.length?`The file and your passphrase work. ${firstNames(older)} has changed since you saved it, so save a new one.`:'On a new phone, this file and your passphrase bring this back.',
  holds:list([...back.map(zone=>firstNames([zone])),...(count?[people(count)]:[])]),
  left:locked.length?`${firstNames(locked)} is locked, so this practice did not check it.`:''};
}
