/** Stage timing for opening a wallet (mobile acceptance, 24 Nov 2026): a fixed set of stage names recorded as local
 * `performance.mark` entries, so a slow or stuck unlock can be located from DevTools without reading any data. Only the names
 * below are recorded: never arguments, values, messages or errors. Marks stay in this page's memory, nothing is sent anywhere.
 * Read them with `performance.getEntriesByType('mark').filter(m=>m.name.startsWith('silo-open:'))`. */
export const SILO_OPEN_STAGES=Object.freeze([
 'click','session','storage-read','storage-done','idb-get','idb-got','idb-tx-done','unwrap-start','unwrap-done','decrypt','decrypt-done',
 'engine-import','engine-ready','node-check','node-checked','log-level','worker-open','worker-opened','receive','received',
 'save','get-data','got-data','saved','failed','cleanup-close','cleanup-closed','clear-busy',
]);
const known=new Set(SILO_OPEN_STAGES);

export function siloOpenMark(stage,zone=''){
 if(!known.has(stage))return;
 const z=zone==='xmr'||zone==='zec'||zone==='sol'?`${zone}:`:'';
 try{globalThis.performance?.mark?.(`silo-open:${z}${stage}`);}catch{/* timing is optional */}
}
