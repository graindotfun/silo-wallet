import {siloOpenMark} from './open-timing.mjs';
import {siloNativeVaultWrap,sameStoredRecord,isNativeWrapped,SILO_NATIVE_WRAP_SCOPE} from './native-vault-wrap.mjs';
/** Browser-local encrypted envelopes only. No seed/cache plaintext, cookies or server backup.
 * A write resolves only after its transaction commits; an abort (quota exceeded, eviction, closing) rejects.
 * `wrap` exists only inside the Silo phone apps (lib/silo/native-vault-wrap.mjs); without it this store is exactly the web store. */
export async function siloStore(factory=globalThis.indexedDB,{wrap=siloNativeVaultWrap()}={}){
 const database=await new Promise((resolve,reject)=>{const request=factory.open('grain-silo-research-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('envelopes');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Local encrypted storage unavailable.'));request.onblocked=()=>reject(Error('Local encrypted storage is held by another tab.'));});
 database.onversionchange=()=>database.close();
 const operate=(mode,action)=>new Promise((resolve,reject)=>{let tx;try{tx=database.transaction('envelopes',mode);}catch{reject(Error('Local encrypted storage unavailable.'));return;}const request=action(tx.objectStore('envelopes'));let result;request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(Error('Local encrypted storage unavailable.'));tx.onabort=()=>reject(Error('Local encrypted storage did not save. Check available storage.'));});
 const store={
  read:(zone,network)=>operate('readonly',store=>store.get(`${zone}:${network}`)),
  write:(zone,envelope)=>{if(!envelope?.ciphertext||envelope.zone!==zone)throw Error('Encrypted envelope required.');return operate('readwrite',store=>store.put(envelope,`${zone}:${envelope.network}`));},
  remove:(zone,network)=>operate('readwrite',store=>store.delete(`${zone}:${network}`)),
  // Write-once copy of an envelope as it was before an engine migration. The key binds the label and the ciphertext's start, so a
  // different envelope never replaces an archived one, and archiving the same envelope again is a no-op. remove() leaves archives.
  archive:(zone,envelope,label)=>{if(!envelope?.ciphertext||envelope.zone!==zone||!/^[a-z0-9-]{1,40}$/.test(label))throw Error('Encrypted envelope required.');const key=`${zone}:${envelope.network}:archive:${label}:${envelope.ciphertext.slice(0,32)}`;return operate('readonly',store=>store.get(key)).then(existing=>existing?(sameSiloEnvelope(existing,envelope)?key:Promise.reject(Error('A different archived backup exists.'))):operate('readwrite',store=>store.add(envelope,key)).then(()=>key));},
  readArchive:key=>operate('readonly',store=>store.get(key)),
  // Archived envelopes for a zone and network, oldest key order. Only removeArchive() deletes one; remove() never does.
  archives:async(zone,network)=>{const prefix=`${zone}:${network}:archive:`,keys=(await operate('readonly',store=>store.getAllKeys())).filter(key=>typeof key==='string'&&key.startsWith(prefix));return Promise.all(keys.map(async key=>({key,envelope:await operate('readonly',store=>store.get(key))})));},
  removeArchive:key=>{if(typeof key!=='string'||!key.includes(':archive:'))throw Error('Archive key required.');return operate('readwrite',store=>store.delete(key));},
  close:()=>database.close(),
 };
 if(!wrap)return store;
 return nativeWrappedSiloStore(store,operate,database,wrap);
}
/** The phone-app variant of the same store: every value is wrapped by the device keystore before it is written and unwrapped after it is read.
 * Same keys, same results, same refusals. Every mutation (write, archive, remove) uses a strict-durability transaction and resolves only after
 * it committed; a write also needs the native wrap verified first. A failed wrap or an aborted transaction rejects and leaves the previous value.
 * A record that cannot be unwrapped (tampered, moved, key gone) throws on read instead of reading as empty, so no flow mistakes it for a free
 * slot. occupancy() never opens the record: shape, name and part count plus one small native check of the first part ('unreadable' if it
 * fails), so a large Monero wallet is classified in one bridge call. An older unwrapped record is 'unwrapped' there; the read that unlocks
 * it rewrites it wrapped in place, only if it is still the same record and only after the wrapped copy verified, and sets `protection` to
 * 'protected' or (migration failed, record kept as it was) 'unprotected', which the UI turns into recovery-only. */
function nativeWrappedSiloStore(plain,operate,database,wrap){
 const name=key=>`grain-silo-research-v1/envelopes/${key}`;
 const commit=action=>new Promise((resolve,reject)=>{let tx;try{tx=database.transaction('envelopes','readwrite',{durability:'strict'});}catch{reject(Error('Local encrypted storage unavailable.'));return;}let result;action(tx.objectStore('envelopes'),value=>{result=value;});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(Error('Local encrypted storage unavailable.'));tx.onabort=()=>reject(Error('Local encrypted storage did not save. Check available storage.'));});
 const get=key=>operate('readonly',store=>store.get(key));
 // True only when the wrapped copy replaced the unwrapped record in a committed transaction.
 const migrate=(key,stored)=>wrap.serial(async()=>{const record=await wrap.seal(name(key),stored);return Boolean(await commit((store,set)=>{const request=store.get(key);request.onsuccess=()=>{if(sameStoredRecord(request.result,stored)){store.put(record,key);set(true);}};}));}).catch(()=>false);
 const load=async key=>{siloOpenMark('idb-get');const stored=await get(key);siloOpenMark('idb-got');siloOpenMark('unwrap-start');const value=await wrap.open(name(key),stored);siloOpenMark('unwrap-done');if(value&&value===stored&&typeof stored==='object'){out.protection=await migrate(key,stored)?'protected':'unprotected';return value;}if(value)out.protection='protected';return value;};
 const status=async key=>{const stored=await get(key);if(stored===undefined||stored===null)return 'empty';if(isNativeWrapped(stored)||stored?.scope===SILO_NATIVE_WRAP_SCOPE)return await wrap.probe(name(key),stored)?'stored':'unreadable';return typeof stored==='object'?'unwrapped':'unreadable';};
 const out={
  /** After a read: 'protected', or 'unprotected' when an unwrapped record could not be migrated (it is kept as it was). */
  protection:null,
  read:(zone,network)=>load(`${zone}:${network}`),
  /** 'empty' | 'stored' (wrapped, first part opens) | 'unwrapped' (older record; migrated by the read that unlocks it) | 'unreadable'.
   * Metadata and one small native call only; never the passphrase. */
  occupancy:(zone,network)=>status(`${zone}:${network}`),
  /** Archive keys only, without opening any archive. */
  archiveKeys:async(zone,network)=>{const prefix=`${zone}:${network}:archive:`;return (await operate('readonly',store=>store.getAllKeys())).filter(key=>typeof key==='string'&&key.startsWith(prefix));},
  write:(zone,envelope)=>{if(!envelope?.ciphertext||envelope.zone!==zone)throw Error('Encrypted envelope required.');const key=`${zone}:${envelope.network}`,pinned=structuredClone(envelope);return wrap.serial(async()=>{const record=await wrap.seal(name(key),pinned);return commit((store,set)=>{store.put(record,key);set(key);});});},
  remove:(zone,network)=>wrap.serial(()=>commit(store=>{store.delete(`${zone}:${network}`);})),
  archive:(zone,envelope,label)=>{if(!envelope?.ciphertext||envelope.zone!==zone||!/^[a-z0-9-]{1,40}$/.test(label))throw Error('Encrypted envelope required.');const key=`${zone}:${envelope.network}:archive:${label}:${envelope.ciphertext.slice(0,32)}`,pinned=structuredClone(envelope);return load(key).then(existing=>existing?(sameSiloEnvelope(existing,pinned)?key:Promise.reject(Error('A different archived backup exists.'))):wrap.serial(async()=>{const record=await wrap.seal(name(key),pinned);await commit(store=>{store.add(record,key);});return key;}));},
  readArchive:key=>load(key),
  // An archive this device can no longer open is still listed (envelope null, unreadable true), so the list and its deletion keep working.
  archives:async(zone,network)=>{const prefix=`${zone}:${network}:archive:`,keys=(await operate('readonly',store=>store.getAllKeys())).filter(key=>typeof key==='string'&&key.startsWith(prefix));return Promise.all(keys.map(async key=>{try{return {key,envelope:await load(key)};}catch{return {key,envelope:null,unreadable:true};}}));},
  removeArchive:key=>{if(typeof key!=='string'||!key.includes(':archive:'))throw Error('Archive key required.');return wrap.serial(()=>commit(store=>{store.delete(key);}));},
  close:plain.close,
 };
 return out;
}
/** True when `incoming` is the envelope already stored, so re-importing that same backup cannot replace a wallet. */
export function sameSiloEnvelope(stored,incoming){return Boolean(stored&&incoming)&&['zone','network','salt','iv','ciphertext','version','plainBytes'].every(key=>stored[key]===incoming[key])&&JSON.stringify(stored.extraChunks??null)===JSON.stringify(incoming.extraChunks??null);}
/** Creating, seed-restoring or importing writes the browser's single slot for a network. A different stored wallet is never replaced;
 * unlocking the stored wallet, or importing that same envelope, is allowed. */
export function assertSiloSlotAvailable(stored,{restore,imported}={}){if(stored&&(!restore||imported)&&!sameSiloEnvelope(stored,imported))throw Error('stored-wallet');}
