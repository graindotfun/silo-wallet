'use client';
import {useMemo} from 'react';
import {ATOMIC_PAUSED_COPY} from '@/lib/silo/atomic-status-copy.mjs';
import {ACTIVITY_CHAINS,ACTIVITY_TYPES,updatedLine} from '@/lib/silo/activity-feed.mjs';
import {filterAppHistory,siloAppHistory} from '@/lib/silo/app-history.mjs';
import {SiloAppHistory} from './silo-app-history';
import type {RefreshResult,SiloActivityItem,SiloSolanaActivityStatus} from './silo-activity-feed';
import type {SiloActivityPage} from './silo-solana-activity';
import type {SiloXmrHistoryRow} from './silo-overview';
const CHAIN:Record<string,string>={all:'All',sol:'Solana',xmr:'Monero'},TYPE:Record<string,string>={all:'Everything',sent:'Sent',received:'Received',swap:'Swaps'};
/** Activity in the iPhone app: the same rows as "what happened" on the home, all of them. Presentation only: silo-activity-feed.tsx reads and refreshes. */
export function SiloAppActivity({page,monero,moneroAt,swaps,test,now,filter,choose,open,openSwap,swapsPaused,status,busy,refresh,refreshed,savedError,notes,onLoadOlder,concealed}:{page:SiloActivityPage|null;monero:SiloXmrHistoryRow[]|null;moneroAt:number;swaps:unknown[];test:boolean;now:number;filter:{chain:string;type:string};choose:(next:{chain:string;type:string})=>void;open:SiloActivityItem[];openSwap:(item:SiloActivityItem)=>void;swapsPaused:Partial<Record<'xmr-sol'|'sol-xmr',boolean>>;status:SiloSolanaActivityStatus;busy:boolean;refresh:()=>void;refreshed:RefreshResult|null;savedError:boolean;notes:string[];onLoadOlder:(()=>void)|null;concealed:boolean}){
 const all=useMemo(()=>siloAppHistory({page,monero,moneroAt,swaps,test,now}),[page,monero,moneroAt,swaps,test,now]),rows=filterAppHistory(all,filter);
 const sol=status==='off'?'Solana payments are not loaded in this build. Swaps saved on this phone still show here.'
  :status==='locked'?'Open your Solana wallet to see its payments here.'
  :status==='consent'?'Solana payments do not load by themselves right now. Load them below, or turn on automatic loading in Settings.'
  :status==='busy'?`Too many requests right now.${page?' This is the last list that was loaded.':''} Try again in a minute.`
  :status==='error'?'Solana payments could not be loaded. Tap Refresh to try again.':'';
 const closed=filter.chain==='xmr'?monero===null:filter.chain==='sol'&&page===null&&!!sol;// the line above the list already says what to do
 const said=[filter.chain!=='xmr'?sol:'',filter.chain!=='sol'&&monero===null?'Open your Monero wallet to see its payments here.':'',savedError?'Swaps saved on this phone could not be read. They have not been deleted.':'',
  ...(refreshed?.failed??[]).filter(label=>!(label==='Solana'&&sol)).map(label=>`${label} could not be updated.`),...(refreshed?.skipped??[]).map(label=>`${label} was not refreshed this time. The list may be older.`)].filter(Boolean);
 return <section className="silo-app-activity" aria-label="All activity">
  <div className="silo-app-seg" role="radiogroup" aria-label="Show activity from">{ACTIVITY_CHAINS.map((id:string)=><button key={id} type="button" role="radio" aria-checked={filter.chain===id} onClick={()=>choose({...filter,chain:id})}>{CHAIN[id]}</button>)}</div>
  <div className="silo-app-activity-tools">
   <select aria-label="Type" value={filter.type} onChange={event=>choose({...filter,type:event.target.value})}>{ACTIVITY_TYPES.map((id:string)=><option key={id} value={id}>{TYPE[id]}</option>)}</select>
   <button type="button" disabled={busy} aria-busy={busy||undefined} onClick={refresh}>{busy&&<i className="silo-m-spin" aria-hidden="true"/>}{busy?'Checking…':'Refresh'}</button>
  </div>
  {open.length>0&&<ul className="silo-app-now" aria-label="In progress">{open.map(item=>{const text=<><span className="silo-tl-sentence">{item.sentence}</span><small>{item.status}{item.dir&&swapsPaused[item.dir]?` ${ATOMIC_PAUSED_COPY[item.dir]}`:''}</small></>;
   return <li key={item.id} className="silo-tl-row" data-now="true">{item.dir&&swapsPaused[item.dir]?<p>{text}</p>:<button type="button" className="silo-app-row" onClick={()=>openSwap(item)}>{text}</button>}</li>;})}</ul>}
  {said.map(line=><p key={line} className="silo-app-activity-say" role="status">{line}</p>)}
  {rows.length>0?<div className="silo-app-activity-list" data-testid="activity-rows"><SiloAppHistory rows={rows} concealed={concealed}/></div>
   :!busy&&!closed&&<div className="silo-app-activity-none" role="status"><strong>{all.length?'Nothing matches':'Nothing here yet'}</strong><p>{all.length?'Choose All and Everything to see the full list.':'Money you get or send shows up here. A new payment can take a moment.'}</p></div>}
  {onLoadOlder&&<button type="button" className="silo-app-activity-more" disabled={busy} onClick={onLoadOlder}>Show more</button>}
  {refreshed?.updated&&<p className="silo-app-activity-fine" role="status" data-testid="updated-line">{updatedLine(refreshed.at)}</p>}
  <details className="silo-send-about silo-app-activity-about"><summary>About this list</summary>
   <p>It shows your Solana and Monero payments, and swaps saved on this phone.</p>
   {status!=='off'&&<p>Solana is public. To load it, Silo sends your address to its server (on Cloudflare) and to Alchemy, our Solana provider. Silo and Cloudflare see your address, your IP address and the time. Alchemy sees your address and its transactions, not your IP address. You can turn off automatic loading in Settings.</p>}
   <p>Monero payments are read by the app on this phone. The list updates when Monero syncs.</p>
   {notes.map(note=><p key={note}>{note}</p>)}
  </details>
 </section>;
}
