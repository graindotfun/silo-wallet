import {atomicRecordActive,usdcAtomicRecordActive} from './atomic-driver.mjs';
import {reverseRecordActive,usdcReverseRecordActive} from './atomic-reverse-driver.mjs';
/** For "If I lose this phone": when a running swap last changed, so the page never says a file saved before it holds everything. Only a time is
 * published, only while the Monero wallet is open, and nothing is stored: a locked phone does not say that a swap exists. */
export const siloSwapRunning=record=>atomicRecordActive(record)||reverseRecordActive(record)||usdcAtomicRecordActive(record)||usdcReverseRecordActive(record);
let changedAt=null;const listeners=new Set();
/** @param {number|null} next null while the Monero wallet is locked. */
export function publishSwapChange(next){if(next===changedAt)return;changedAt=next;for(const listener of listeners)listener();}
export const swapChangeSnapshot=()=>changedAt;
/** @param {()=>void} listener */
export function subscribeSwapChange(listener){listeners.add(listener);return()=>{listeners.delete(listener);};}
