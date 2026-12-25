'use client';
import {useEffect,useId,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {ChevronRight,Info,X} from 'lucide-react';
import {siloInApp} from '@/lib/silo/app-shell.mjs';

/* App-only pieces of the iPhone redesign (owner, 19 Dec 2026): short (i) sheets instead of paragraphs, the Guides list in
   Settings, and toasts near the thumb instead of notices at the top. Presentation only: no wallet state is read or kept here. */

const noop=()=>()=>{};
/** True inside the iOS app. Stable for the page's life (the shell sets it before the page runs); false on the web and Android. */
export function useSiloInApp(){return useSyncExternalStore(noop,siloInApp,()=>false);}

/** A bottom sheet: scrim, grab handle, Escape and a drag down close it; focus moves in and returns to the opener. */
export function SiloSheet({open,onClose,title,children,tall=false}:{open:boolean;onClose:()=>void;title:ReactNode;children:ReactNode;tall?:boolean}){
 const id=useId(),panel=useRef<HTMLDivElement>(null),opener=useRef<Element|null>(null),drag=useRef<{y:number;dy:number}|null>(null);
 useEffect(()=>{if(!open)return;opener.current=document.activeElement;requestAnimationFrame(()=>panel.current?.focus());
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose();};addEventListener('keydown',key);
  return()=>{removeEventListener('keydown',key);(opener.current as HTMLElement|null)?.focus?.();};},[open,onClose]);
 if(!open)return null;
 const move=(dy:number)=>{if(panel.current)panel.current.style.transform=dy>0?`translateY(${dy}px)`:'';};
 return <div className="silo-sheet-layer" data-tall={tall||undefined}>
  <div className="silo-sheet-scrim" onClick={onClose} aria-hidden="true"/>
  <div ref={panel} className="silo-sheet" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} tabIndex={-1}
   onPointerDown={event=>{if((event.target as Element).closest('.silo-sheet-grab,.silo-sheet-head'))drag.current={y:event.clientY,dy:0};}}
   onPointerMove={event=>{if(!drag.current)return;drag.current.dy=Math.max(0,event.clientY-drag.current.y);move(drag.current.dy);}}
   onPointerUp={()=>{const d=drag.current;drag.current=null;if(d&&d.dy>90)onClose();else move(0);}}>
   <div className="silo-sheet-grab" aria-hidden="true"/>
   <div className="silo-sheet-head"><h2 id={`${id}-t`}>{title}</h2><button type="button" className="silo-sheet-close" aria-label="Close" onClick={onClose}><X size={20} aria-hidden="true"/></button></div>
   <div className="silo-sheet-body">{children}</div>
  </div>
 </div>;
}

/** The (i) next to a screen title or a field: opens a short sheet. `guide` adds a link to the full article in Settings > Guides. */
export function SiloInfoButton({title,children,guide,label}:{title:string;children:ReactNode;guide?:string;label?:string}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="silo-info-button" aria-label={label??`About ${title}`} onClick={()=>setOpen(true)}><Info size={20} aria-hidden="true"/></button>
  <SiloSheet open={open} onClose={()=>setOpen(false)} title={title}>{children}
   {guide&&<p className="silo-sheet-link"><a href={`#settings/guides`} onClick={()=>{setOpen(false);sessionStorage.setItem('silo-guide',guide);}}>Read the guide</a></p>}
   <button type="button" className="silo-sheet-done" onClick={()=>setOpen(false)}>Got it</button>
  </SiloSheet></>;
}

/** Toasts: `siloToast('Backup saved')` from anywhere. One at a time, above the tab bar, gone after a few seconds. */
export function siloToast(text:string,tone:'info'|'busy'|'ok'='info'){dispatchEvent(new CustomEvent('silo-toast',{detail:{text,tone}}));}
export function SiloToasts(){
 const [toast,setToast]=useState<{text:string;tone:string;key:number}|null>(null);
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>|undefined;
  const show=(event:Event)=>{const detail=(event as CustomEvent).detail;if(!detail||typeof detail.text!=='string')return;setToast({text:detail.text,tone:detail.tone??'info',key:Date.now()});clearTimeout(timer);timer=setTimeout(()=>setToast(null),detail.tone==='busy'?6000:3200);};
  // Saving a backup through the system sheet: say it where the person is looking, right after the sheet closes.
  const saved=(event:Event)=>{const status=(event as CustomEvent).detail?.status;if(status==='saved')show(new CustomEvent('x',{detail:{text:'Backup saved',tone:'ok'}}));};
  addEventListener('silo-toast',show);addEventListener('silo-native-save',saved);
  return()=>{removeEventListener('silo-toast',show);removeEventListener('silo-native-save',saved);clearTimeout(timer);};},[]);
 return <div className="silo-toasts" aria-live="polite">{toast&&<p key={toast.key} className="silo-toast" data-tone={toast.tone}>{toast.tone==='busy'&&<span className="silo-toast-spin" aria-hidden="true"/>}{toast.text}</p>}</div>;
}

const SILO_TEAM_EMAIL='hello@silo.trading';
type Guide={id:string;title:string;lead:string;body:ReactNode};
/** The long explanations live here, once (owner, 19 Dec 2026). Every line states what the app does today, nothing more. */
export const SILO_GUIDES:Guide[]=[
 {id:'keys',title:'How Silo keeps your wallet',lead:'Your keys stay on this phone.',body:<>
  <p>Silo makes your wallet keys on this phone and seals them with your passphrase. Silo has no copy and no server that can see them.</p>
  <p>Silo cannot reset your passphrase, and your email cannot open your wallet.</p>
  <p>Lock the wallet when you are done. While it is unlocked, the app can use your keys to sign what you approve.</p>
  <p>Silo is in beta and has not been externally audited. Use small amounts.</p></>},
 {id:'passphrase',title:'Your passphrase',lead:'One passphrase opens every wallet.',body:<>
  <p>Pick at least 12 characters. A few unrelated words are easy to remember and hard to guess.</p>
  <p>The passphrase is never shown or saved. Write it down somewhere safe, away from this phone.</p>
  <p>Face ID can open the wallet for you on this phone. Your passphrase still works if Face ID is off or changes.</p></>},
 {id:'backup',title:'Backups',lead:'The only way back if you lose this phone.',body:<>
  <p>A backup is one file, sealed with your passphrase. Save it off this phone: Files, iCloud Drive or AirDrop to another device.</p>
  <p>Then check it: choose the file, type its passphrase. Silo opens it and confirms it holds this wallet. Nothing is shown or changed.</p>
  <p>Added another wallet? Save a new backup, so one file covers both.</p>
  <p>Deleting the app without a backup loses the wallet. The money stays on the network, but nobody can reach it.</p>
  <p>You can also write down the recovery phrase on paper. Anyone who sees it can spend your money.</p>
  <p>Keep the passphrase away from the backup file. Anyone with both can open the wallet. Lose both, and the money is gone.</p></>},
 {id:'receive',title:'Getting paid',lead:'Show the code or share the address.',body:<>
  <p>Open Receive, pick the coin, then show the code or share the address.</p>
  <p>Solana and Monero have different addresses. Money sent on the wrong network is usually lost, so check the coin with the person paying you.</p>
  <p>Monero you receive can be spent after 10 confirmations, about 20 minutes.</p></>},
 {id:'send',title:'Sending money',lead:'Check first. A payment cannot be undone.',body:<>
  <p>Check who gets it, the network and the amount, then hold the button to send.</p>
  <p>Not confirmed yet means Silo is still checking. Held or expired means nothing was sent.</p>
  <p>Never send a second time until Activity shows what happened to the first payment.</p></>},
 {id:'privacy',title:'Public and private money',lead:'Solana is public. Monero is private.',body:<>
  <p><strong>Solana</strong> is a public network. Anyone can see Solana balances and payments.</p>
  <p><strong>Monero</strong> hides amounts and who paid whom. Your Monero wallet syncs through a node, which sees your IP address and when you connect.</p>
  <p>Give each payer a new Monero address, so they cannot link their payments to each other. Every address pays into the same wallet.</p></>},
 {id:'sync',title:'Why Monero takes a moment',lead:'It checks the network on this phone.',body:<>
  <p>Monero keeps your balance private by scanning new blocks on this phone. The first sync can take a few minutes. Your balance appears when it finishes.</p>
  <p>Money you just received needs 10 confirmations, about 20 minutes, before you can spend it.</p></>},
 {id:'swap',title:'Swaps',lead:'Trade SOL and XMR inside Silo.',body:<>
  <p>A swap trades with a market maker. Silo shows the price and the fee before you approve.</p>
  <p>A swap takes several steps across two networks. The swap card in Activity shows each step and anything you need to do.</p>
  <p>If the other side does not finish, the swap follows its refund path. The beta terms explain what happens in each case.</p></>},
 {id:'trouble',title:'When something goes wrong',lead:'Read the first line of the message.',body:<>
  <p>Most messages say what happened to your money first. Nothing was changed means your money is where it was.</p>
  <p>Too many requests means wait a minute and try again.</p>
  <p>Paused means new payments are stopped for now. Your money, addresses and backups stay available.</p>
  <p>A wrong passphrase changes nothing. Check capital letters and spaces, and that the backup is for this network.</p></>},
 {id:'team',title:'Write to the team',lead:'By email, or a message on X.',body:<>
  <p><strong>Never send a recovery phrase, a passphrase or a private key. The team will never ask for one.</strong></p>
  <p>Say what you tried and what the screen said. Silo adds nothing to the email: no address, no balance, no wallet file.</p>
  <p><a className="silo-guide-act" href={`mailto:${SILO_TEAM_EMAIL}?subject=${encodeURIComponent('Silo help')}`}>Email {SILO_TEAM_EMAIL}</a></p>
  <p>To get an answer without sharing an email address, send a direct message to @SiloXMR on X.</p></>},
 {id:'test',title:'Test network',lead:'This build uses test money.',body:<>
  <p>This build runs on Solana devnet and Monero stagenet. Test coins have no value and cannot be sold.</p>
  <p>Test balances are separate from real ones. Nothing you do here touches real money.</p></>},
];

/** Settings > Guides: a list; each guide opens in a tall sheet. A guide asked for by an (i) sheet opens straight away. */
export function SiloGuides({extra}:{extra?:ReactNode}){
 const [open,setOpen]=useState<string|null>(null);
 useEffect(()=>{const wanted=sessionStorage.getItem('silo-guide');if(wanted){sessionStorage.removeItem('silo-guide');setOpen(wanted);}},[]);
 const guide=SILO_GUIDES.find(item=>item.id===open);
 return <div className="silo-guides">
  <div className="silo-list" role="list">{SILO_GUIDES.map(item=><button key={item.id} type="button" role="listitem" className="silo-list-row" onClick={()=>setOpen(item.id)}><span>{item.title}<small>{item.lead}</small></span><ChevronRight size={18} aria-hidden="true"/></button>)}</div>
  {extra}
  <SiloSheet open={Boolean(guide)} onClose={()=>setOpen(null)} title={guide?.title??''} tall><div className="silo-guide-body">{guide?.body}</div></SiloSheet>
 </div>;
}
