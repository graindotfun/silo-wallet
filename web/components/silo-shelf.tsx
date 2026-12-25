'use client';
import {useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react';
import {ChevronRight,CircleAlert,Pencil,Plus} from 'lucide-react';
import {siloAmount,siloUnits} from '@/lib/silo/amounts.mjs';
import {shortAmount} from '@/lib/silo/app-history.mjs';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {SHELF_MAX,SHELF_NAME_MAX,addSilo,editSilo,putIn,removeSilo,shelfServerSnapshot,shelfSnapshot,shelfView,subscribeShelf,takeOut,type SiloShelf,type SiloShelfFeed} from '@/lib/silo/shelf.mjs';
import {SiloSheet} from './silo-app-ui';
import {siloDisplayAmount,siloUsd} from './silo-price';
// Silos with a name (iPhone app, owner, 24 Dec 2026, idea 6 light). A split of one Monero balance, on paper: nothing on these screens sends, signs, makes an
// address or asks the network for anything. The names and amounts are kept by the open wallet inside its own sealed data (silo-native-zone.tsx).

export const useSiloShelf=():SiloShelfFeed|null=>useSyncExternalStore(subscribeShelf,shelfSnapshot,shelfServerSnapshot);
/** `#silos/index`, `#silos/new`, `#silos/<id>` and `#silos/<id>-in|-out|-edit`. */
const place=(slot:string)=>{const at=/^([a-f0-9]{16})(?:-(in|out|edit))?$/.exec(slot);return at?{id:at[1],part:at[2]??''}:{id:'',part:slot==='new'?'new':''};};
const parent=(slot:string)=>{const at=place(slot);return at.id&&at.part?at.id:'index';};
export function siloShelfTitle(slot:string,feed:SiloShelfFeed|null){
 const {id,part}=place(slot),name=feed?.shelf.items.find(item=>item.id===id)?.name.toLowerCase();if(part==='new'&&feed)return 'new silo';if(!name)return 'silos';
 return part==='in'?`add to ${name}`:part==='out'?`take from ${name}`:part==='edit'?`edit ${name}`:name;
}
export const siloShelfBack=(slot:string,feed:SiloShelfFeed|null)=>{const up=parent(slot);return {to:slot==='index'?null:up,label:slot==='index'?'Monero':up==='index'?'Silos':feed?.shelf.items.find(item=>item.id===up)?.name??'Silos'};};

const xmr=(atomic:string)=>shortAmount(`${siloUnits(atomic,12)} XMR`) as string,bare=(atomic:string)=>xmr(atomic).replace(/ XMR$/,'');
const usd=(atomic:string,price:number|null)=>price===null||atomic==='0'?null:siloUsd((siloDisplayAmount(atomic,12)??0)*price);
const parse=(value:string)=>{try{return String(siloAmount(value.replace(/\.$/,''),12));}catch{return null;}};
const Hidden=()=><span className="silo-m-hidden" aria-label="Amount hidden"/>;

/** One silo: the dome fills from the bottom, and the words turn dark where the fill covers them. */
function Dome({name,lines,fill,loose=false,busy=false}:{name:string;lines:(string|null)[];fill:number;loose?:boolean;busy?:boolean}){
 const words=<span className="silo-dome-words"><strong>{name}</strong>{lines.filter(Boolean).map(line=><small key={line}>{line}</small>)}{busy&&<i className="silo-m-spin" aria-hidden="true"/>}</span>;
 return <span className="silo-dome" data-loose={loose||undefined} data-empty={fill<=0||undefined} style={{'--fill':Math.max(0,Math.min(1,fill))} as CSSProperties}>{words}<span className="silo-dome-fill" aria-hidden="true">{words}</span></span>;
}

function Saving({feed}:{feed:SiloShelfFeed}){
 if(feed.failed)return <p role="alert" className="silo-shelf-say"><CircleAlert size={18} aria-hidden="true"/>That change was not saved, so it was put back. Try again.</p>;
 return feed.saving?<p role="status" className="silo-shelf-say" data-wait><i className="silo-m-spin" aria-hidden="true"/>Saving. This waits for Monero to finish its check, so keep Silo open.</p>:null;
}

type Context={/** Monero, in atomic units; null while no balance is known. */total:string|null;/** False: the balance is the one from the last check. */fresh:boolean;price:number|null;concealed:boolean};
/** The way in, on the Monero page. */
export function SiloShelfRow({feed,total,fresh,concealed,onOpen}:{feed:SiloShelfFeed;total:string|null;fresh:boolean;concealed:boolean;onOpen:()=>void}){
 const view=shelfView(feed.shelf,total,{fresh}),count=view.rows.length;
 return <button type="button" className="silo-coin-swap silo-shelf-row" onClick={onOpen}><i className="silo-shelf-mini" aria-hidden="true">{[.75,.4,.6].map((level,index)=><b key={index} style={{'--fill':count?concealed?.5:(view.rows[index]?.fill??0):level} as CSSProperties}/>)}</i>
  <span><strong>{count?count===1?view.rows[0].name:`${count} silos`:'Split it into silos'}</strong><small>{view.over?'They add up to more than you have':count?concealed||view.loose===null?view.rows.map(row=>row.name).join(', '):view.loose==='0'?'All of it is in silos':`${xmr(view.loose)} is loose`:'Rent, a trip, a rainy day'}</small></span><ChevronRight size={18} aria-hidden="true"/></button>;
}

export function SiloShelfScreen({feed,slot,context,opened,go,back,onWallet}:{feed:SiloShelfFeed|null;slot:string;context:Context;/** The Monero wallet is open. */opened:boolean;go:(slot:string)=>void;/** Up one screen. */back:()=>void;onWallet:()=>void}){
 const {id,part}=place(slot);
 if(!feed)return <section className="silo-shelf-none"><h2>{opened?'silos can\u2019t be changed now':'open Monero first'}</h2><p>{opened?'This Monero wallet is open to read only, or is still being saved.':'Your silos are locked inside your Monero wallet.'}</p><button type="button" className="silo-shelf-go" onClick={onWallet}>{opened?'See Monero':'Open Monero'}</button></section>;
 if(feed.shelf.keep!==undefined)return <section className="silo-shelf-none"><h2>made by a newer Silo</h2><p>These silos are safe in your wallet, but this version cannot show them. Update the app. Your money is not affected.</p></section>;
 const view=shelfView(feed.shelf,context.total,context),item=view.rows.find(row=>row.id===id),save=(next:SiloShelf)=>{void feed.save(next);};
 if(part==='new')return <Form key="new" shelf={feed.shelf} price={context.price} concealed={false} onDone={(name,goal)=>{const next=addSilo(feed.shelf,{name,goal});save(next);go(next.items[next.items.length-1].id);}}/>;
 if(item&&part==='edit')return <Form key={id} shelf={feed.shelf} price={context.price} concealed={context.concealed} item={item} onDone={(name,goal)=>{save(editSilo(feed.shelf,id,{name,goal}));back();}} onRemove={()=>{save(removeSilo(feed.shelf,id));go('index');}}/>;
 if(item&&(part==='in'||part==='out'))return <Amount key={slot} dir={part} has={part==='in'?view.loose:item.amount} name={item.name} context={context} onDone={amount=>{save(part==='in'?putIn(feed.shelf,id,amount,{total:context.total}):takeOut(feed.shelf,id,amount));back();}}/>;
 if(item)return <One feed={feed} item={item} view={view} context={context} go={go} onTake={amount=>save(takeOut(feed.shelf,id,amount))}/>;
 return <Shelf feed={feed} view={view} context={context} go={go}/>;
}

type View=ReturnType<typeof shelfView>;type Item=View['rows'][number];
function Shelf({feed,view,context,go}:{feed:SiloShelfFeed;view:View;context:Context;go:(slot:string)=>void}){
 const {concealed,price,fresh}=context,hide=(words:string|null)=>concealed?null:words,full=view.rows.length>=SHELF_MAX;
 const note=<p className="silo-shelf-note">A silo is a note about your money, not a separate pot. It is all one Monero balance, Send can spend any of it, and silos do not add privacy.</p>;
 if(!view.rows.length)return <section className="silo-shelf"><div className="silo-shelf-grid" aria-hidden="true"><Dome name="" lines={[]} fill={.62}/><Dome name="" lines={[]} fill={.34}/><Dome name="" lines={[]} fill={.5} loose/></div>
  <h2>give your Monero names</h2><p>Rent, a trip, a rainy day. Nothing is sent, so there is no fee and no wait.</p><Saving feed={feed}/><button type="button" className="silo-shelf-go" onClick={()=>go('new')}>Make a silo</button>{note}</section>;
 return <section className="silo-shelf">
  <div className="silo-shelf-top"><p><span>private, in Monero</span><b>{concealed?<Hidden/>:view.total===null?'Checking':usd(view.total,price)??xmr(view.total)}</b>{!concealed&&view.total!==null&&(price!==null||!fresh)&&<small>{[usd(view.total,price)?xmr(view.total):null,fresh?null:'from the last check'].filter(Boolean).join(', ')}</small>}</p>
   <button type="button" className="silo-m-pill" disabled={full} {...siloWhy([full,`${SHELF_MAX} silos is the most.`])} onClick={()=>go('new')}><Plus size={16} aria-hidden="true"/>New silo</button></div>
  {view.over&&<p className="silo-shelf-over" role="status"><CircleAlert size={20} aria-hidden="true"/><span><strong>{concealed?'Your silos add up to more than you have':`Your silos add up to ${xmr(view.over)} more than you have`}</strong><small>Did you spend from one? Open it and take that out.</small></span></p>}
  <Saving feed={feed}/>
  <ul className="silo-shelf-grid">{view.rows.map(row=><li key={row.id}><button type="button" onClick={()=>go(row.id)}><Dome name={row.name} fill={concealed?.5:row.fill} lines={[hide(bare(row.amount)),hide(row.goal?`of ${bare(row.goal)}`:usd(row.amount,price))]}/></button></li>)}
   <li><Dome loose name="Loose" fill={concealed?.5:view.looseFill} lines={[hide(view.loose===null?null:bare(view.loose)),hide(view.loose===null?null:usd(view.loose,price))]} busy={view.loose===null}/></li></ul>
  {note}
 </section>;
}

function One({feed,item,view,context,go,onTake}:{feed:SiloShelfFeed;item:Item;view:View;context:Context;go:(slot:string)=>void;onTake:(amount:string)=>void}){
 const {concealed,price}=context,empty=item.amount==='0',fix=view.over===null||empty?null:BigInt(view.over)<BigInt(item.amount)?view.over:item.amount,dollars=usd(item.amount,price);
 const line=fix?concealed?'Your silos add up to more than you have. Did you spend from this one?':`Your silos add up to ${xmr(view.over as string)} more than you have. Did you spend from this one?`:concealed?'':item.done?'You got there.':item.toGo?`${xmr(item.toGo)} to go.`:'';
 return <section className="silo-one" aria-label={item.name}>
  <div className="silo-one-head">{line&&<p>{line}</p>}<button type="button" className="silo-m-pill" onClick={()=>go(`${item.id}-edit`)}><Pencil size={16} aria-hidden="true"/>Name and goal</button><Saving feed={feed}/></div>
  <div className="silo-one-fill" style={{'--fill':concealed?.4:item.fill} as CSSProperties}>
   <div><p className="silo-one-big" data-long={xmr(item.amount).length>12||undefined}>{concealed?<Hidden/>:xmr(item.amount)}</p>{!concealed&&<p>{[dollars,item.goal?`of ${xmr(item.goal)}`:null].filter(Boolean).join(', ')}</p>}</div>
   <div className="silo-one-acts">{price!==null&&!concealed&&<small>Its value moves with the price of Monero.</small>}
    {fix?<button type="button" data-main onClick={()=>onTake(fix)}>{concealed?'Take it out of here':`Take out ${xmr(fix)}`}</button>:<button type="button" data-main onClick={()=>go(`${item.id}-in`)}>Add money</button>}
    <button type="button" disabled={empty&&!concealed} {...siloWhy([empty&&!concealed,'There is nothing in it yet.'])} onClick={()=>go(`${item.id}-out`)}>{fix?'Take out another amount':'Take out'}</button></div>
  </div>
 </section>;
}

function Amount({dir,has,name,context,onDone}:{dir:'in'|'out';/** What there is to move; null while the balance is not known. */has:string|null;name:string;context:Context;onDone:(amount:string)=>void}){
 const [value,setValue]=useState(''),[error,setError]=useState(''),{price,concealed}=context,amount=parse(value),over=amount!==null&&has!==null&&BigInt(amount)>BigInt(has),none=has==='0',from=dir==='in'?'loose':`in ${name}`;
 const submit=()=>{if(!amount||over)return;try{onDone(amount);}catch(failure){setError(failure instanceof Error?failure.message:'That did not work. Try again.');}};
 return <form className="silo-shelf-amount" onSubmit={event=>{event.preventDefault();submit();}}>
  <label><span className="sr-only">Amount in XMR</span><input value={value} onChange={event=>{setValue(event.target.value);setError('');}} placeholder="0" inputMode="decimal" enterKeyHint="done" autoComplete="off" data-amount-pad="" data-pad-slot="silo-shelf-pad" data-decimals={12} data-symbol="XMR" data-long={value.length>8||undefined} aria-describedby="silo-shelf-has"/></label>
  <p className="silo-shelf-worth">{amount&&price!==null?`XMR, about ${usd(amount,price)}`:'XMR'}</p>
  <div className="silo-shelf-has" id="silo-shelf-has" data-over={over||undefined}><span role={over?'status':undefined}>{has===null?<><i className="silo-m-spin" aria-hidden="true"/>Reading your balance</>:concealed?over?`That is more than is ${from}`:'Amounts are hidden':none?dir==='in'?'Nothing is loose right now':`Nothing is in ${name}`:`${over?'Only ':''}${xmr(has)} is ${from}`}</span>{has!==null&&!none&&!concealed&&<button type="button" onClick={()=>{setValue(siloUnits(has,12));setError('');}}>All of it</button>}</div>
  {error&&<p role="alert" className="silo-shelf-say">{error}</p>}
  <div id="silo-shelf-pad" className="silo-shelf-pad"/>
  <button type="submit" className="silo-shelf-go" data-keyboard-keep disabled={!amount||over||has===null} {...siloWhy([has===null,'Your balance is still being read.'],[over,`That is more than is ${from}.`],[!amount,'Type an amount first.'])}>{dir==='in'?'Add it':'Take it out'}</button>
  <p className="silo-shelf-note">Nothing is sent. No fee, no wait.</p>
 </form>;
}

function Form({shelf,item,price,concealed,onDone,onRemove}:{shelf:SiloShelf;item?:Item;price:number|null;concealed:boolean;onDone:(name:string,goal:string|null)=>void;onRemove?:()=>void}){
 const [name,setName]=useState(item?.name??''),[masked,setMasked]=useState(concealed&&Boolean(item?.goal)),[goal,setGoal]=useState(item?.goal&&!concealed?siloUnits(item.goal,12):''),[error,setError]=useState(''),[asking,setAsking]=useState(false),target=goal.trim()?parse(goal.trim()):null;
 const submit=()=>{if(goal.trim()&&!target){setError('Type the goal as an amount, or leave it empty.');return;}try{onDone(name,masked?item?.goal??null:target);}catch(failure){setError(failure instanceof Error?failure.message:'That did not work. Try again.');}};
 let help:ReactNode=masked?'Your goal is hidden, and stays as it is until you type a new one.':'In Monero. You can leave it empty.';if(target&&price!==null)help=`About ${usd(target,price)} today. That moves with the price of Monero.`;
 return <form className="silo-shelf-form" onSubmit={event=>{event.preventDefault();submit();}}>
  <label><span>Name</span><input value={name} maxLength={SHELF_NAME_MAX} onChange={event=>{setName(event.target.value);setError('');}} placeholder="Rent" autoComplete="off" autoCorrect="off" enterKeyHint="done" name="silo-name"/></label>
  <label><span>Goal, if there is one</span><input value={goal} onChange={event=>{setGoal(event.target.value);setMasked(false);setError('');}} placeholder={masked?'Hidden':'0'} inputMode="decimal" enterKeyHint="done" autoComplete="off" data-amount-pad="" data-decimals={12} data-symbol="XMR" name="silo-goal" aria-describedby="silo-goal-help"/><small id="silo-goal-help">{help}</small></label>
  {error&&<p role="alert" className="silo-shelf-say"><CircleAlert size={18} aria-hidden="true"/>{error}</p>}
  <button type="submit" className="silo-shelf-go" data-keyboard-keep disabled={!name.trim()} {...siloWhy([!name.trim(),'Give it a name first.'])}>{item?'Save':'Make it'}</button>
  {item&&<button type="button" className="silo-shelf-quiet" onClick={()=>setAsking(true)}>Remove this silo</button>}
  {!item&&!shelf.items.length&&<p className="silo-shelf-note">Kept inside your Monero wallet: locked on this phone, and in the next backup file you save.</p>}
  {item&&<SiloSheet open={asking} onClose={()=>setAsking(false)} title={`Remove ${item.name}?`}><p>What is in it becomes loose again. No money moves.</p><button type="button" className="silo-shelf-go" onClick={onRemove}>Remove it</button></SiloSheet>}
 </form>;
}
