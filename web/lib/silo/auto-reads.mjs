/** Automatic loading of the Solana balance and public activity (owner decision, 22 December 2026; it replaces the ask-first
 * rule of 23 October 2026). On by default, with these limits:
 *  - nothing that carries the address starts by itself before this browser was told: a new wallet is told in the create,
 *    import and restore forms, an existing one by a one-time note;
 *  - an earlier "no" stays off, whatever notice it was made under;
 *  - an earlier "yes" keeps working when the privacy notice gets a new version. It lapses only when WHAT is sent or WHO
 *    receives it changes: then, and only then, change SILO_AUTO_READS_SCOPE, and people who said yes see the note again.
 * Scope solana-address-v1: the public Solana address, sent to Silo's server (on Cloudflare) and by it to Alchemy, for the balance
 * and the recent activity. A row without a scope was written before scopes existed (notices v3 to v5). The question in the wallet
 * named the balance, the activity and the same two receivers, so such a row counts as this scope. The notice behind it was not
 * always right: v5 said the activity list was not in the live wallet, while it already was (v6, section 2, corrects that).
 * Solana only. The choice is kept per Solana network. Nothing here sends anything. */
export const SILO_AUTO_READS_KEY='grain-silo-auto-reads-v1';
export const SILO_AUTO_READS_NOTICE='silo-beta-privacy-v6';
/** A full address, so the link also works in the phone app, whose own pages are not on silo.trading. */
export const SILO_AUTO_READS_NOTICE_URL=`https://silo.trading/${SILO_AUTO_READS_NOTICE}`;
export const SILO_AUTO_READS_SCOPE='solana-address-v1';
const FIRST_SCOPE='solana-address-v1',networks=['mainnet-beta','devnet'],bases=['choice','note-shown','new-wallet'];
function readAll(storage){try{const value=JSON.parse(storage.getItem(SILO_AUTO_READS_KEY)??'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
/** true: load. false: refused, never load. null: this browser was not told yet (or what is sent changed), so nothing loads by itself. */
export function readSiloAutoReads(storage,network,scope=SILO_AUTO_READS_SCOPE){
 if(!networks.includes(network))return null;
 const row=readAll(storage)[network];
 if(!row||row.version!==1||typeof row.enabled!=='boolean')return null;
 if(row.enabled===false)return false;
 return (row.scope===undefined?FIRST_SCOPE:row.scope)===scope?true:null;
}
/** A "no" must never fall back to an older "yes". When storage refuses the full row, the same choices are written in a shorter form
 * (it replaces a longer value, so it fits where a full storage refuses more); failing that, the stored choices are erased, so this
 * browser counts as not told yet: nothing loads until it is told again. */
function saveRefusal(storage,all,network){
 const short=Object.fromEntries(networks.filter(name=>typeof all[name]?.enabled==='boolean').map(name=>[name,{version:1,enabled:all[name].enabled,...(all[name].scope===undefined||!all[name].enabled?{}:{scope:all[name].scope})}]));
 try{storage.setItem(SILO_AUTO_READS_KEY,JSON.stringify(short));}catch{/* tried below */}
 if(readSiloAutoReads(storage,network)===false)return true;
 try{storage.removeItem(SILO_AUTO_READS_KEY);}catch{/* a storage that refuses everything is read as not told */}
 return false;
}
/** Records on or off; returns whether it was saved (one that cannot be saved holds for this page only). */
export function writeSiloAutoReads(storage,network,enabled,basis='choice'){
 if(!networks.includes(network)||typeof enabled!=='boolean'||!bases.includes(basis))throw Error('Invalid automatic-read choice.');
 const all=readAll(storage);
 try{all[network]={version:1,notice:SILO_AUTO_READS_NOTICE,scope:SILO_AUTO_READS_SCOPE,enabled,basis,decidedAt:new Date().toISOString().slice(0,10)};storage.setItem(SILO_AUTO_READS_KEY,JSON.stringify(all));if(readSiloAutoReads(storage,network)===enabled)return true;}catch{/* full or blocked */}
 return enabled?false:saveRefusal(storage,all,network);
}
/** After this browser was told (basis 'note-shown' or 'new-wallet'): turns loading on unless it was refused, here or in another
 * tab. Returns the state that now holds. */
export function startSiloAutoReads(storage,network,basis){
 if(basis!=='note-shown'&&basis!=='new-wallet')throw Error('Say how this browser was told.');
 const stored=readSiloAutoReads(storage,network);if(stored!==null)return stored;
 writeSiloAutoReads(storage,network,true,basis);return true;
}
