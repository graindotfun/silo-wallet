// Silos with a name (iPhone app, owner, 24 Dec 2026, idea 6 light): a split of ONE Monero balance, on paper. Names, amounts and goals live inside the wallet's own
// sealed data (silo-native-zone.tsx), so they are locked on the phone and travel in its backup. Nothing here moves money, makes an address or talks to a node,
// and no silo can hold money back: Send can always spend all of it. Pure functions; amounts are atomic units as decimal text, summed exactly.
export const SHELF_VERSION=1,SHELF_MAX=12,SHELF_NAME_MAX=18;
const TOP=18446744073709551615n;
const fail=(message,code)=>Object.assign(Error(message),{siloShelf:code});
/** @typedef {{id:string,name:string,amount:string,goal:string|null,at:number}} SiloShelfItem */
/** @typedef {{version:number,changedAt:number,items:SiloShelfItem[],keep?:unknown}} SiloShelf */
/** @returns {SiloShelf} */
export const emptyShelf=()=>({version:SHELF_VERSION,changedAt:0,items:[]});
const atomic=(value,zero=true)=>{if(typeof value!=='string'||!/^(0|[1-9]\d{0,19})$/.test(value))return null;const n=BigInt(value);return n>TOP||(!zero&&n===0n)?null:n;};
export function shelfName(value,items=[],own=''){
 const name=typeof value==='string'?value.normalize('NFC').replace(/\s+/g,' ').trim():'';
 if(!name)throw fail('Give it a name.','name');if([...name].length>SHELF_NAME_MAX)throw fail(`Use at most ${SHELF_NAME_MAX} characters.`,'name');
 if(/[\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(name))throw fail('That name has characters that are not allowed.','name');
 if(name.toLowerCase()==='loose'||items.some(item=>item.id!==own&&item.name.toLowerCase()===name.toLowerCase()))throw fail('You already have a silo with that name.','name');
 return name;
}
/** Reads what a wallet's sealed data holds. Rows that are not well formed are dropped; a shelf from a newer Silo is kept untouched in `keep` and not shown.
 * @param {any} raw @returns {SiloShelf} */
export function readShelf(raw){
 if(raw===undefined||raw===null)return emptyShelf();
 if(typeof raw!=='object'||raw.version!==SHELF_VERSION||!Array.isArray(raw.items))return {...emptyShelf(),keep:raw};
 const items=[];
 for(const row of raw.items.slice(0,SHELF_MAX))try{
  if(typeof row?.id!=='string'||!/^[a-f0-9]{16}$/.test(row.id)||items.some(item=>item.id===row.id)||atomic(row.amount)===null)continue;
  items.push({id:row.id,name:shelfName(row.name,items),amount:row.amount,goal:atomic(row.goal,false)===null?null:row.goal,at:Number.isSafeInteger(row.at)&&row.at>0?row.at:0});
 }catch{/* A row that cannot be read is money that shows as loose; the balance itself is never touched. */}
 return {version:SHELF_VERSION,changedAt:Number.isSafeInteger(raw.changedAt)&&raw.changedAt>0?raw.changedAt:0,items};
}
/** What goes into the sealed data, or undefined when there is nothing to keep (an untouched wallet keeps its old shape).
 * @param {SiloShelf|null|undefined} shelf */
export function sealedShelf(shelf){
 if(!shelf)return undefined;if(shelf.keep!==undefined)return shelf.keep;if(!shelf.items.length&&!shelf.changedAt)return undefined;
 return {version:SHELF_VERSION,changedAt:shelf.changedAt,items:shelf.items.map(({id,name,amount,goal,at})=>({id,name,amount,goal,at}))};
}
const held=shelf=>shelf.items.reduce((sum,item)=>sum+BigInt(item.amount),0n);
const next=(shelf,items,now)=>{if(shelf.keep!==undefined)throw fail('These silos were made by a newer Silo. Update the app to change them.','newer');return {version:SHELF_VERSION,changedAt:now,items};};
const find=(shelf,id)=>{const item=shelf.items.find(row=>row.id===id);if(!item)throw fail('That silo is not here anymore.','missing');return item;};
const goalOf=goal=>{if(goal===null||goal===undefined||goal==='')return null;if(atomic(goal,false)===null)throw fail('Type the goal as an amount, or leave it empty.','goal');return goal;};
const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');
/** @param {SiloShelf} shelf @param {{name:string,goal?:string|null}} input */
export function addSilo(shelf,{name,goal=null},{now=Date.now(),id=newId()}={}){
 if(shelf.items.length>=SHELF_MAX)throw fail(`${SHELF_MAX} silos is the most. Remove one first.`,'limit');
 return next(shelf,[...shelf.items,{id,name:shelfName(name,shelf.items),amount:'0',goal:goalOf(goal),at:now}],now);
}
/** @param {SiloShelf} shelf @param {string} id @param {{name:string,goal?:string|null}} input */
export function editSilo(shelf,id,{name,goal=null},{now=Date.now()}={}){
 find(shelf,id);const label=shelfName(name,shelf.items,id),target=goalOf(goal);return next(shelf,shelf.items.map(item=>item.id===id?{...item,name:label,goal:target}:item),now);
}
/** What it held is loose again. No money moves. @param {SiloShelf} shelf @param {string} id */
export function removeSilo(shelf,id,{now=Date.now()}={}){find(shelf,id);return next(shelf,shelf.items.filter(item=>item.id!==id),now);}
/** Only what is loose can go in, so the silos never add up to more than there is. `total` is the checked balance, null while it is not known.
 * @param {SiloShelf} shelf @param {string} id @param {string} amount @param {{total:string|null,now?:number}} context */
export function putIn(shelf,id,amount,{total,now=Date.now()}){
 const item=find(shelf,id),add=atomic(amount,false),all=total===null?null:atomic(total);if(add===null)throw fail('Type an amount first.','amount');
 if(all===null)throw fail('Monero is still catching up. Try again when the balance is checked.','unknown');
 if(held(shelf)+add>all)throw fail('That is more than is loose.','loose');
 return next(shelf,shelf.items.map(row=>row.id===id?{...row,amount:String(BigInt(item.amount)+add)}:row),now);
}
/** @param {SiloShelf} shelf @param {string} id @param {string} amount */
export function takeOut(shelf,id,amount,{now=Date.now()}={}){
 const item=find(shelf,id),take=atomic(amount,false);if(take===null)throw fail('Type an amount first.','amount');
 if(take>BigInt(item.amount))throw fail(`${item.name} does not have that much.`,'amount');
 return next(shelf,shelf.items.map(row=>row.id===id?{...row,amount:String(BigInt(item.amount)-take)}:row),now);
}
const share=(part,whole)=>whole>0n?Math.min(1,Number(part*10000n/whole)/10000):0;
/** What the screens show. `total` null: the balance is not checked now, so nothing is said about what is loose or missing.
 * `over`: the silos add up to more than there is, because money that was in one was spent; the person says which. Never settled by itself.
 * `fresh` false: the total is from an earlier check, so nothing is concluded from it being too small.
 * @param {SiloShelf} shelf @param {string|null} total @param {{fresh?:boolean}} [context] */
export function shelfView(shelf,total,{fresh=true}={}){
 const inSilos=held(shelf),all=total===null?null:atomic(total),short=all!==null&&inSilos>all,loose=all===null||(short&&!fresh)?null:all>inSilos?all-inSilos:0n,over=all!==null&&short&&fresh?inSilos-all:null,whole=all!==null&&all>inSilos?all:inSilos;
 return {newer:shelf.keep!==undefined,total:all===null?null:String(all),inSilos:String(inSilos),loose:loose===null?null:String(loose),looseFill:loose===null?0:share(loose,whole),over:over===null?null:String(over),
  rows:shelf.items.map(item=>{const amount=BigInt(item.amount),goal=item.goal===null?null:BigInt(item.goal);
   // With a goal a silo fills toward it. Without one it shows its share of the money.
   return {...item,fill:goal===null?share(amount,whole):share(amount,goal),toGo:goal===null?null:String(goal>amount?goal-amount:0n),done:goal!==null&&amount>=goal};})};
}
// The open wallet hands its shelf to the screens here. In memory only; null while Monero is locked, held or read-only.
/** @typedef {{shelf:SiloShelf,saving:boolean,failed:boolean,save:(next:SiloShelf)=>Promise<boolean>}} SiloShelfFeed */
/** @type {SiloShelfFeed|null} */
let feed=null;const listeners=new Set();
/** @param {SiloShelfFeed|null} value */
export function publishShelf(value){if(feed===value)return;feed=value;for(const listener of listeners)listener();}
/** @param {()=>void} listener */
export function subscribeShelf(listener){listeners.add(listener);return()=>{listeners.delete(listener);};}
export const shelfSnapshot=()=>feed;
export const shelfServerSnapshot=()=>null;
