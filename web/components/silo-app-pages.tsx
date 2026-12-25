'use client';
import {useSyncExternalStore,type ReactNode} from 'react';
import {ArrowDownLeft,BookUser,ChevronRight,CircleHelp,Clock,Coins,Eye,EyeOff,FileCheck2,History,Info,LockKeyhole,MonitorSmartphone,Network,Palette,ReceiptText,RefreshCw,ScanFace,ShieldCheck,Wrench} from 'lucide-react';
import {SILO_IDLE_LOCK_MS} from '@/lib/silo/idle-lock.mjs';
import {SILO_OFFLINE,SILO_WHO,siloReceiveStep} from '@/lib/silo/app-words.mjs';
import type {siloAppHistory} from '@/lib/silo/app-history.mjs';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {SiloAssetIcon} from './silo-asset-icon';
import {SiloAppHistory} from './silo-app-history';
import {useSiloContacts} from './silo-contacts';
import {useSiloDeviceUnlock} from './silo-device-unlock';

/* Screens of the iPhone app that only arrange what the wallet already knows (owner, 23 Dec 2026): the coin page, the step before an
   address, no connection, Settings and "Who sees what". Presentation only: every button opens a screen that already exists, and
   nothing here signs, sends, stores or asks the network for anything. */

const subscribeOnline=(changed:()=>void)=>{addEventListener('online',changed);addEventListener('offline',changed);return()=>{removeEventListener('online',changed);removeEventListener('offline',changed);};};
/** What the phone says about its own connection. "Online" is not a promise that Silo's server or a node can be reached. */
export function useSiloOnline(){return useSyncExternalStore(subscribeOnline,()=>navigator.onLine,()=>true);}

const lockMinutes=Math.round(SILO_IDLE_LOCK_MS/60000);
type Row={icon:ReactNode;title:string;sub?:string;word?:string;onClick:()=>void};
/** Rows in one card: icon, name, one line, chevron. */
export function SiloRows({rows,label}:{rows:Row[];label:string}){
 return <div className="silo-rows" role="group" aria-label={label}>{rows.map(row=><button key={row.title} type="button" className="silo-list-row silo-rows-row" onClick={row.onClick}><i aria-hidden="true">{row.icon}</i><span>{row.title}{row.sub&&<small>{row.sub}</small>}</span>{row.word&&<em>{row.word}</em>}<ChevronRight size={18} aria-hidden="true"/></button>)}</div>;
}

type HistoryRows=ReturnType<typeof siloAppHistory>;
/** One coin: how much, the two things to do with it, the way to the other side, what happened, and its backup. */
export function SiloCoinPage({coin,look,amount,usd,funds,concealed,offline,onReceive,onSend,onSwap,silos=null,rows,feed,onAll,backup,onBackup,onDetails}:{coin:'sol'|'xmr';look:{fill:string;ink:string};amount:ReactNode;usd:string|null;funds:string|null;concealed:boolean;offline:boolean;onReceive:()=>void;onSend:()=>void;onSwap:(()=>void)|null;silos?:ReactNode;rows:HistoryRows;feed:{title:string;busy:boolean;notes:string[]};onAll:()=>void;backup:string;onBackup:()=>void;onDetails:()=>void}){
 const isX=coin==='xmr',name=isX?'Monero':'Solana',why=siloWhy([offline,SILO_OFFLINE.why]),long=typeof amount==='string'?amount.length:0;
 return <>
  <section className="silo-coin" aria-label={name} style={{background:look.fill,color:look.ink}}>
   <div className="silo-coin-top"><SiloAssetIcon asset={coin}/><span className="silo-coin-tag">{isX?<EyeOff size={14} aria-hidden="true"/>:<Eye size={14} aria-hidden="true"/>}{isX?'Private':'Public'}</span></div>
   <p className="silo-coin-big" data-long={long>16?'2':long>9?'1':undefined}>{concealed?<span className="silo-m-hidden" aria-label="Amount hidden"/>:amount}</p>
   <p className="silo-coin-sub">{[usd&&!concealed?usd:null,funds].filter(Boolean).join(' · ')||name}</p>
   <div className="silo-coin-acts" role="group" aria-label={`${name} actions`}><button type="button" onClick={onReceive}>Receive</button><button type="button" data-main disabled={offline} {...why} onClick={onSend}>Send</button></div>
  </section>
  {onSwap&&<button type="button" className="silo-coin-swap" disabled={offline} {...why} onClick={onSwap}><SiloAssetIcon asset={isX?'sol':'xmr'}/><span><strong>{isX?'Turn some into Solana':'Make some of it private'}</strong><small>{isX?'Swap into Solana, which is public':'Swap into Monero'}</small></span><ChevronRight size={18} aria-hidden="true"/></button>}
  {silos}
  <section className="silo-coin-feed" aria-labelledby="silo-coin-feed-title">
   <div className="silo-tiles-head"><h2 id="silo-coin-feed-title">what happened</h2><button type="button" className="silo-m-pill" onClick={onAll}><History size={16} aria-hidden="true"/>See all</button></div>
   {rows.length>0?<SiloAppHistory rows={rows} concealed={concealed}/>:<p className="silo-m-feed-note" role="status">{feed.busy&&<i className="silo-m-spin" aria-hidden="true"/>}{offline?SILO_OFFLINE.tag:feed.title==='Nothing here yet'?feed.title:feed.notes[0]??feed.title}</p>}
  </section>
  <SiloRows label={`More for ${name}`} rows={[{icon:<FileCheck2 size={20}/>,title:'Backup',word:backup,onClick:onBackup},{icon:<Info size={20}/>,title:'About this wallet',onClick:onDetails}]}/>
 </>;
}

/** Receive, while there is no address to show: what is missing and the one button that fixes it. */
export function SiloReceiveStep({name,state,onBackup,onWallet}:{name:string;state:'none'|'locked'|'backup'|'opening';onBackup:()=>void;onWallet:()=>void}){
 const step=siloReceiveStep({name,state});
 return <section className="silo-receive-none" aria-labelledby="silo-receive-step">
  <div className="silo-step-body" role="status"><span className="silo-step-icon" aria-hidden="true">{state==='backup'?<FileCheck2 size={36}/>:state==='locked'?<LockKeyhole size={36}/>:state==='none'?<ArrowDownLeft size={36}/>:<b className="silo-m-spin"/>}</span>
   <h2 id="silo-receive-step">{step.title}</h2><p>{step.line}</p>{step.time&&<span className="silo-step-tag"><Clock size={16} aria-hidden="true"/>{step.time}</span>}</div>
  {step.button&&<button type="button" className="silo-step-go" onClick={step.go==='backup'?onBackup:onWallet}>{step.button}</button>}
 </section>;
}

export function SiloOfflineCard(){return <section className="silo-offline-card" aria-labelledby="silo-offline-title"><h2 id="silo-offline-title">{SILO_OFFLINE.title}</h2><p>{SILO_OFFLINE.line}</p></section>;}

type Go=(page:'backup'|'lock'|'contacts'|'who'|'display'|'fees'|'guides'|'about')=>void;
/** Settings, by what a person is worried about and not by how the wallet is built. */
export function SiloAppSettings({go,backup}:{go:Go;backup:string}){
 const {contacts}=useSiloContacts(),device=useSiloDeviceUnlock();
 return <div className="silo-app-settings">
  <SiloRows label="Safety" rows={[{icon:<ShieldCheck size={20}/>,title:'If I lose this phone',sub:backup,onClick:()=>go('backup')},
   {icon:<ScanFace size={20}/>,title:'Face ID and lock',sub:`${device.enabled===true?'On, locks':'Locks'} after ${lockMinutes} minutes`,onClick:()=>go('lock')},
   {icon:<BookUser size={20}/>,title:'People',sub:contacts.length?`${contacts.length} saved`:'Names for addresses you pay often',onClick:()=>go('contacts')}]}/>
  <SiloRows label="Privacy, look and fees" rows={[{icon:<Eye size={20}/>,title:'Who sees what',sub:'What leaves this phone, and to whom',onClick:()=>go('who')},
   {icon:<Palette size={20}/>,title:'Look',sub:'Colours and hiding amounts',onClick:()=>go('display')},
   {icon:<ReceiptText size={20}/>,title:'Fees',sub:'What a send and a swap cost',onClick:()=>go('fees')}]}/>
  <SiloRows label="Help" rows={[{icon:<CircleHelp size={20}/>,title:'Guides',sub:'Short answers, one thing at a time',onClick:()=>go('guides')},
   {icon:<Info size={20}/>,title:'About Silo',sub:'Version, networks and this build',onClick:()=>go('about')}]}/>
 </div>;
}

export function SiloLockNote(){return <section className="silo-offline-card silo-lock-note" aria-labelledby="silo-lock-title"><h2 id="silo-lock-title">Silo locks itself</h2><p>After {lockMinutes} minutes without a touch. While a swap still needs this phone, it stays open until that step is done. The Lock button closes it at once.</p></section>;}

export function SiloMoreAbout({onBuild,onNetworks,onDevices}:{onBuild:()=>void;onNetworks:()=>void;onDevices:()=>void}){
 return <div className="silo-app-settings"><SiloRows label="More" rows={[{icon:<Wrench size={20}/>,title:'What this build can do',onClick:onBuild},{icon:<Network size={20}/>,title:'Other networks',onClick:onNetworks},{icon:<MonitorSmartphone size={20}/>,title:'Account and devices',onClick:onDevices}]}/></div>;
}

/** The one place in the app that says who can see what. The facts are those of lib/silo/disclosures.mjs, in plain words. */
export function SiloWhoSees({onLoading}:{onLoading:(()=>void)|null}){
 return <div className="silo-app-settings silo-who">{(['sol','xmr','evm'] as const).map(id=><section key={id} className="silo-offline-card" aria-labelledby={`silo-who-${id}`}>
   <h2 id={`silo-who-${id}`}><SiloAssetIcon asset={id}/>{SILO_WHO[id].title}</h2><dl>{SILO_WHO[id].rows.map(([who,what])=><div key={who}><dt>{who}</dt><dd>{what}</dd></div>)}</dl></section>)}
  <section className="silo-offline-card" aria-labelledby="silo-who-swap"><h2 id="silo-who-swap"><Coins size={22} aria-hidden="true"/>{SILO_WHO.swap.title}</h2><dl>{SILO_WHO.swap.rows.map(([who,what])=><div key={who}><dt>{who}</dt><dd>{what}</dd></div>)}</dl></section>
  {onLoading&&<SiloRows label="Choices" rows={[{icon:<RefreshCw size={20}/>,title:'Automatic loading',sub:'Your Solana balance and activity. On or off.',onClick:onLoading}]}/>}
 </div>;
}
