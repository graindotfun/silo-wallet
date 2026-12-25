import {siloPassphraseProblem} from './passphrase-strength.mjs';
/** The first five minutes (iPhone app, owner, 23 Dec 2026, idea 3): the words and small decisions of the one path that makes both wallets. Pure: it holds no
 * key, reads no storage and never keeps a passphrase. The wallets make, seal and check themselves exactly as before (silo-first-wallets.tsx). */
export const FIRST_NAMES=Object.freeze({solana:'Solana',xmr:'Monero',evm:'Ethereum, Base and BNB',btc:'Bitcoin'});
/** What the passphrase step says while a person types. `ok` is the same rule the wallets apply themselves. */
export function firstPassphrase(value,again){
 const length=value.length,problem=length?siloPassphraseProblem(value):null;
 const fill=Math.min(1,length/16);
 if(!length)return {ok:false,fill:0,word:'',say:'Three or four odd words work well.'};
 if(length<12)return {ok:false,fill,word:'',say:`${12-length} more to go.`};
 if(problem)return {ok:false,fill:Math.min(fill,.7),word:'easy to guess',say:problem};
 if(!again)return {ok:false,fill,word:'good',say:'Good. Now type it once more.'};
 if(again!==value)return {ok:false,fill,word:'good',say:value.startsWith(again)?'Keep going.':'These two do not match yet.'};
 return {ok:true,fill,word:'good',say:'Good. Keep it somewhere you trust.'};
}
/** Names in a sentence: "Solana and Monero". */
export const firstNames=zones=>zones.map(zone=>FIRST_NAMES[zone]??zone).join(' and ');
/** What the saved file holds, said truthfully: a wallet that was not made is named as missing. `wanted` is what this build offers. */
export function firstFileWords(inFile,wanted){
 const missing=wanted.filter(zone=>!inFile.includes(zone));
 return {holds:firstNames(inFile),missing:missing.length?`${firstNames(missing)} is not in this file yet. After you add it, save a new file.`:''};
}
/** Why a picked file did not pass. A sealed file cannot say whether the passphrase or the file is wrong, so "not the passphrase you picked" is said only
 * when it is known: the typed one differs from the one these wallets were just made with. */
export function firstProofWords(verdict,{typedDiffers=false}={}){
 if(verdict==='passphrase')return typedDiffers?{title:'that didn\u2019t open it',say:'That is not the passphrase you picked. Nothing is lost: your wallets are still open on this phone.',hint:'Check capitals and spaces. Tap Show to see what you type.',again:'passphrase'}
  :{title:'that didn\u2019t open it',say:'The file did not open with this passphrase. Nothing is lost: your wallets are still open on this phone.',hint:'Check the passphrase, or save the file again.',again:'file'};
 if(verdict==='missing')return {title:'not the whole file',say:'This file does not hold all your wallets. Pick the one you just saved.',hint:'',again:'file'};
 if(verdict==='different'||verdict==='older')return {title:'a different file',say:'This file opens, but it is not the current backup of these wallets. Pick the one you just saved, or save a new one.',hint:'',again:'file'};
 if(verdict==='busy')return {title:'one more moment',say:'A wallet is still working. Try again in a minute.',hint:'',again:'passphrase'};
 return {title:'not a silo file',say:'That file is not a Silo backup. Pick the one you just saved.',hint:'',again:'file'};
}
/** A mark (no secret, one word) that this phone made its wallets on this path and has not proven the file yet. If Silo locks or closes in between, the path
 * goes on from the file after the unlock, and Monero still holds its first sync: a first sync takes minutes and would block saving the file. */
const PENDING='grain-silo-first-run:v1';
export function firstPending(storage){try{return storage?.getItem(PENDING)==='file';}catch{return false;}}
export function setFirstPending(storage,on){try{if(on)storage.setItem(PENDING,'file');else storage.removeItem(PENDING);}catch{/* Without the mark Home still asks for the backup. */}}
