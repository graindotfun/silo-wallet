/** The ORIGINAL sealed wallet copies kept after a "switch to one passphrase", until the person deletes them. Ciphertext only (what was already
 * stored at rest), small (Solana and EVM; Monero uses its own archive in the local store), write-once, read back before anything is replaced.
 * `storage` is injected (localStorage in the browser); any failure to keep a copy throws, and the caller then replaces nothing. */
const PREFIX='silo-legacy-envelope:';
const fail=(message,reason)=>Object.assign(Error(message),{siloLegacy:reason});
/** @param {Storage} storage @param {{zone:string,envelope:any,proof?:string|null}} row */
export function archiveLegacyEnvelope(storage,{zone,envelope,proof=null}){
 if(!['solana','evm','btc'].includes(zone)||!envelope||typeof envelope.ciphertext!=='string'||typeof envelope.address!=='string')throw fail('Only a sealed Solana, EVM or Bitcoin wallet copy can be kept.','shape');
 const key=`${PREFIX}${zone}:${envelope.ciphertext.slice(0,32)}`,text=JSON.stringify({version:1,zone,savedAt:Date.now(),envelope,proof});
 if(text.length>4096)throw fail('The original copy is too large to keep.','size');
 try{
  const existing=storage.getItem(key);if(existing!==null&&existing!==undefined){if(JSON.parse(existing).envelope?.ciphertext===envelope.ciphertext)return key;throw fail('A different original copy already uses this slot.','slot');}
  storage.setItem(key,text);if(storage.getItem(key)!==text)throw fail('The original copy could not be saved.','storage');
 }catch(error){if(error?.siloLegacy)throw error;throw fail('This browser cannot keep the original copy, so nothing was changed.','storage');}
 return key;
}
export function listLegacyEnvelopes(storage){
 const rows=[];try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(typeof key!=='string'||!key.startsWith(PREFIX))continue;try{const row=JSON.parse(storage.getItem(key));if(row&&row.version===1&&['solana','evm','btc'].includes(row.zone))rows.push({key,zone:row.zone,savedAt:row.savedAt,envelope:row.envelope,proof:row.proof??null});}catch{/* an unreadable row is left alone and listed as nothing */}}}catch{/* storage unavailable: nothing to list */}
 return rows;
}
export function removeLegacyEnvelopes(storage,keys){let removed=0;for(const key of keys){if(typeof key==='string'&&key.startsWith(PREFIX)){try{storage.removeItem(key);removed++;}catch{/* kept: the safe direction */}}}return removed;}
/* Silo phone apps only (a device keystore bridge is present, lib/silo/native-vault-wrap.mjs): the same rows, wrapped by the device keystore
 * before they reach localStorage, so the original passphrase-sealed copies kept after a passphrase switch get the same at-rest protection as
 * the active wallet. Same keys and refusals as above; `wrap` is the adapter. A row is written, read back and opened again before this
 * resolves, so the caller replaces the active wallet only after its original is verifiably kept; that includes the same copy kept earlier
 * without wrapping, which is migrated and verified first (a failure keeps it as it was and refuses, so nothing is replaced). An older
 * unwrapped row is listed with `unprotected: true` until its migration verified (the original text is put back on any failure); a row the
 * device can no longer open is listed as `unreadable`, so it can be deleted. The web never calls these. */
async function migrateRow(storage,wrap,key,text,row){
 let next;try{next=JSON.stringify(await wrap.seal(nativeName(key),row));}catch{return false;}
 try{if(storage.getItem(key)!==text)return false;storage.setItem(key,next);if(storage.getItem(key)===next&&(await openRow(wrap,key,next)).row?.envelope?.ciphertext===row.envelope?.ciphertext)return true;}catch{/* put back below */}
 try{storage.setItem(key,text);}catch{/* storage unavailable: nothing more to undo */}
 return false;
}
const nativeName=key=>`silo-legacy-envelope/${key.slice(PREFIX.length)}`;
async function openRow(wrap,key,text){const parsed=JSON.parse(text);const row=await wrap.open(nativeName(key),parsed);return {row,wrapped:row!==parsed};}
/** @param {Storage} storage @param {{zone:string,envelope:any,proof?:string|null}} row @param {import('./native-vault-wrap.mjs').NativeVaultWrap} wrap */
export async function archiveLegacyEnvelopeNative(storage,{zone,envelope,proof=null},wrap){
 if(!['solana','evm','btc'].includes(zone)||!envelope||typeof envelope.ciphertext!=='string'||typeof envelope.address!=='string')throw fail('Only a sealed Solana, EVM or Bitcoin wallet copy can be kept.','shape');
 const key=`${PREFIX}${zone}:${envelope.ciphertext.slice(0,32)}`,row={version:1,zone,savedAt:Date.now(),envelope,proof};
 if(JSON.stringify(row).length>4096)throw fail('The original copy is too large to keep.','size');
 return wrap.serial(async()=>{
  let existing;try{existing=storage.getItem(key);}catch{throw fail('This browser cannot keep the original copy, so nothing was changed.','storage');}
  if(existing!==null&&existing!==undefined){let opened=null;try{opened=await openRow(wrap,key,existing);}catch{/* unreadable: treated as a different copy */}
   if(opened?.row?.envelope?.ciphertext!==envelope.ciphertext)throw fail('A different original copy already uses this slot.','slot');
   if(opened.wrapped||await migrateRow(storage,wrap,key,existing,opened.row))return key;
   throw fail('This device could not protect the copy kept earlier, so nothing was changed.','storage');}
  let text;try{text=JSON.stringify(await wrap.seal(nativeName(key),row));}catch{throw fail('This device could not protect the original copy, so nothing was changed.','storage');}
  try{storage.setItem(key,text);if(storage.getItem(key)!==text)throw Error();if((await openRow(wrap,key,storage.getItem(key))).row?.envelope?.ciphertext!==envelope.ciphertext)throw Error();}
  catch{try{if(storage.getItem(key)===text)storage.removeItem(key);}catch{/* nothing more to undo */}throw fail('This browser cannot keep the original copy, so nothing was changed.','storage');}
  return key;
 });
}
/** @param {Storage} storage @param {import('./native-vault-wrap.mjs').NativeVaultWrap} wrap */
export async function listLegacyEnvelopesNative(storage,wrap){
 const keys=[];try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(typeof key==='string'&&key.startsWith(PREFIX))keys.push(key);}}catch{return [];}
 const rows=[];
 for(const key of keys){
  let text;try{text=storage.getItem(key);}catch{continue;}if(typeof text!=='string')continue;
  let opened;try{opened=await openRow(wrap,key,text);}catch{const zone=key.slice(PREFIX.length).split(':')[0];if(['solana','evm','btc'].includes(zone))rows.push({key,zone,savedAt:null,envelope:null,proof:null,unreadable:true});continue;}
  const row=opened.row;if(!row||row.version!==1||!['solana','evm','btc'].includes(row.zone))continue;
  const protectedNow=opened.wrapped||await wrap.serial(()=>migrateRow(storage,wrap,key,text,row));
  rows.push({key,zone:row.zone,savedAt:row.savedAt,envelope:row.envelope,proof:row.proof??null,...(protectedNow?{}:{unprotected:true})});
 }
 return rows;
}
