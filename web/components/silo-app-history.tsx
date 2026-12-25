'use client';
import {useState} from 'react';
import {ArrowUpRight,Check,ChevronRight,Copy} from 'lucide-react';
import {shortAmount,siloAppHistory} from '@/lib/silo/app-history.mjs';
import {SiloAssetIcon} from './silo-asset-icon';
import {SiloSheet} from './silo-app-ui';
import {useSiloCopied} from './silo-button-feel';
type Row={id:string;network:string;title:string;value:string|null;unknownToken:boolean;when:number|null;day:string;state:string;note:string|null;why:string|null;facts:string[][];href:string|null};
const HIDDEN=/^(Amount|Fee|Network fee|SOL balance change)$/;
/** "what happened" in the iPhone app: a row says Received or Sent, the amount and the date. Everything technical is one tap
 * away, on the transaction's own sheet. Presentation only; the words come from lib/silo/app-history.mjs. */
export function SiloAppHistory({rows,concealed}:{rows:Row[];concealed:boolean}){
 const [openId,setOpenId]=useState<string|null>(null),[copied,setCopied]=useSiloCopied(false as boolean),[copyError,setCopyError]=useState(false);
 const open=rows.find(row=>`${row.network}:${row.id}`===openId)??null;
 const close=()=>{setOpenId(null);setCopyError(false);};
 async function copy(id:string){try{await navigator.clipboard.writeText(id);setCopied(true);setCopyError(false);}catch{setCopied(false);setCopyError(true);}}
 return <><ul className="silo-history">{rows.map(row=><li key={`${row.network}:${row.id}`}><button type="button" className="silo-history-row" onClick={()=>setOpenId(`${row.network}:${row.id}`)}>
   <SiloAssetIcon asset={row.network==='sol'?'sol':'xmr'}/>
   <span className="silo-history-what"><strong>{row.title}</strong><small data-state={row.note?row.state:undefined}>{row.day}{row.note?` · ${row.note}`:''}</small></span>
   {(row.value||row.unknownToken)&&<span className="silo-history-value">{row.unknownToken?'Other token':concealed?<span aria-label="Amount hidden">••••</span>:shortAmount(row.value)}</span>}
   <ChevronRight size={18} aria-hidden="true"/></button></li>)}</ul>
  <SiloSheet open={Boolean(open)} onClose={close} title={open?.title??''}>{open&&<div className="silo-history-sheet">
   {open.why&&<p>{open.why}</p>}
   <dl>{open.facts.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{concealed&&HIDDEN.test(name)?<span aria-label="Amount hidden">••••</span>:value}</dd></div>)}
    <div className={copyError?'silo-history-id':undefined}><dt>Transaction ID</dt><dd><code>{copyError||open.id.length<24?open.id:<><span aria-hidden="true">{open.id.slice(0,8)}…{open.id.slice(-8)}</span><span className="sr-only">{open.id}</span></>}</code></dd></div></dl>
   <button type="button" className="silo-history-main" data-copied={copied||undefined} onClick={()=>void copy(open.id)}>{copied?<Check size={18} aria-hidden="true"/>:<Copy size={18} aria-hidden="true"/>}{copied?'Copied':'Copy transaction ID'}</button>
   <span className="sr-only" role="status">{copied?'Transaction ID copied.':''}</span>
   {copyError&&<p role="status">Copy is unavailable. Select the ID above.</p>}
   {open.href&&<><a className="silo-history-second" href={open.href} rel="noreferrer">Open in a Solana explorer<ArrowUpRight size={18} aria-hidden="true"/></a><p className="silo-history-fine">Opens a public website. It sees your IP address and which payment you looked at.</p></>}
  </div>}</SiloSheet></>;
}
