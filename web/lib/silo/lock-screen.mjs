// "Keep it on my lock screen" (iPhone app, owner, 23 Dec 2026, idea 7). The app can show one countdown on the lock screen: how many of the ten
// pages are in, and about when the money is ready. Two small numbers cross to the app, never an amount, a coin, an address or a payment.
// It is a clock on the phone. No server and no push: a server that could update it would have to know when someone was paid.
const CHOICE='silo-app-lock-screen',CHANGED='silo-lock-screen';
const bridge=()=>{const port=/** @type {any} */(globalThis).__SILO_LOCK_SCREEN__;return port?.version===1?port:null;};
let running=false,shown=null;// what the countdown says now: pages in, and when it runs out
const tell=()=>{try{dispatchEvent(new Event(CHANGED));}catch{/* no window */}};
export const lockScreenThere=()=>bridge()!==null;
export function lockScreenAllowed(store=globalThis.localStorage){try{return store?.getItem(CHOICE)!=='off';}catch{return true;}}
export const lockScreenRunning=()=>running;
/** @param {()=>void} changed */
export function subscribeLockScreen(changed){addEventListener(CHANGED,changed);return()=>removeEventListener(CHANGED,changed);}
const whole=(value,low,high)=>Number.isSafeInteger(value)&&value>=low&&value<=high;
/** @param {'start'|'update'|'stop'|'state'} action @param {{done:number,minutes:number}} [facts] */
async function ask(action,facts){
 const port=bridge();if(!port||facts&&(!whole(facts.done,0,9)||!whole(facts.minutes,1,60)))return 'failed';
 try{const answer=await port.settling(action,facts?.done??0,facts?.minutes??1);return ['on','off','blocked','unsupported'].includes(answer?.status)?answer.status:'failed';}catch{return 'failed';}
}
const says=facts=>({done:facts.done,until:Date.now()+facts.minutes*60_000});
const set=on=>{if(running===on)return;running=on;tell();};
/** @param {{done:number,minutes:number}} facts */
export async function startLockScreen(facts){if(!lockScreenAllowed())return 'off';const status=await ask('start',facts);if(status==='on')shown=says(facts);set(status==='on');return status;}
export async function stopLockScreen(){shown=null;await ask('stop');set(false);}
/** The app was opened again: is the countdown from last time still there? */
export async function findLockScreen(){if(bridge())set(await ask('state')==='on');}
/** What the wallet knows now. Nothing settling any more takes the countdown away. A page that is slow to come moves the time on as well: a minute
 * or more of difference is told, so the clock does not say "Should be ready" while the wallet still counts. @param {{done:number,minutes:number}|null} facts */
export async function refreshLockScreen(facts){if(!running)return;if(!facts){await stopLockScreen();return;}
 const next=says(facts);if(shown?.done===next.done&&Math.abs(next.until-shown.until)<60_000)return;shown=next;set(await ask('update',facts)==='on');}
export async function allowLockScreen(on,store=globalThis.localStorage){try{if(on)store?.removeItem(CHOICE);else store?.setItem(CHOICE,'off');}catch{/* the switch still works for this visit */}if(!on)await stopLockScreen();tell();}
