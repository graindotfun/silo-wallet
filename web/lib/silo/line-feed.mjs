// What the two no-bridge swap panels hand to the line (iPhone app, owner, 23 Dec 2026): their own amount, offer and buttons, one entry per
// direction. Display only, in memory only. The line has no swap of its own: getQuote and swap below are the panels' own functions.
/** @typedef {{swapId:string,result:string,xmr:string,sol:string}} SiloLineDone */
/** @typedef {{on:boolean,amount:string,offer:{xmrAtomic:string,lamports:number,solPerXmr:number,spreadBps:number,expiresAt:number}|null,expired:boolean,quoting:boolean,busy:boolean,solanaReady:boolean,walletReady:boolean,error:string,capXmr:string|null,active:number,done:SiloLineDone[],terms:[string,string][],setAmount:(value:string)=>void,getQuote:()=>void,swap:()=>void,clear:(swapId:string)=>void}} SiloLineEntry */
/** @type {Readonly<{'sol-xmr':SiloLineEntry|null,'xmr-sol':SiloLineEntry|null}>} */
const EMPTY=Object.freeze({'sol-xmr':null,'xmr-sol':null});
let snapshot=EMPTY;
const listeners=new Set();
/** @param {'sol-xmr'|'xmr-sol'} dir @param {SiloLineEntry|null} entry */
export function publishSiloLine(dir,entry){if(snapshot[dir]===entry)return;snapshot=Object.freeze({...snapshot,[dir]:entry});for(const listener of listeners)listener();}
/** @param {()=>void} listener */
export function subscribeSiloLine(listener){listeners.add(listener);return()=>{listeners.delete(listener);};}
export const siloLineSnapshot=()=>snapshot;
export const siloLineServerSnapshot=()=>EMPTY;
