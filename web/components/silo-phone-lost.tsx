'use client';
import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {BookUser,Check,ChevronLeft,CircleAlert,FileCheck,Folder,KeyRound,MapPin,RefreshCw,ShieldCheck,Smartphone,Undo2} from 'lucide-react';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {FIRST_NAMES,firstNames} from '@/lib/silo/first-run.mjs';
import {lostResultWords,lostTryWords,phoneLost,readFileChecks} from '@/lib/silo/phone-lost.mjs';
import {subscribeSwapChange,swapChangeSnapshot} from '@/lib/silo/swap-in-file.mjs';
import {openSiloBackupContacts,siloBackupHasContacts} from '@/lib/silo/contacts-backup.mjs';
import {readSiloSavedZones,useSiloBackupParts} from './silo-backup-parts';
import {useSiloSharedPassphrase} from './silo-shared-passphrase';
import {useSiloFirstWallets,type SiloFirstVerdict,type SiloFirstZone} from './silo-first-wallets';
import {SiloFirstTitle} from './silo-first-run';
import {readSiloFile,saveSiloOneFile} from './silo-one-file';
import {useSiloContacts} from './silo-contacts';
import {SiloAssetIcon} from './silo-asset-icon';
import {SiloFaultText} from './silo-fault-text';
import {SiloRows} from './silo-app-pages';
import {SiloSecretField} from './silo-secret-field';
// "If I lose this phone" (iPhone app, owner, 24 Dec 2026, idea 8). One screen says what Silo has really seen of the backup file and when; the practice asks a
// person to do it once: find the file, type the passphrase. It runs each wallet's own backup check on the picked file. Nothing is erased, restored or sent.
const EVENT='silo-backup-saved-zones';
const subscribe=(changed:()=>void)=>{addEventListener(EVENT,changed);addEventListener('storage',changed);return()=>{removeEventListener(EVENT,changed);removeEventListener('storage',changed);};};
const snapshot=()=>{try{return `${localStorage.getItem('silo-backup-saved-zones')}|${localStorage.getItem('grain-silo-file-check:v1')}`;}catch{return '';}};
export type SiloLost=ReturnType<typeof phoneLost>;
export function useSiloPhoneLost({wallets,due,day,silosAt=0}:{wallets:string[];due:boolean;day:(at:number)=>string;/** When the silos last changed; 0 when there are none or Monero is locked. */silosAt?:number}):SiloLost{
 const seen=useSyncExternalStore(subscribe,snapshot,()=>''),swapAt=useSyncExternalStore(subscribeSwapChange,swapChangeSnapshot,()=>null),{contacts}=useSiloContacts(),read=useMemo(()=>seen?{saved:readSiloSavedZones(),checks:readFileChecks(localStorage)}:{saved:null,checks:{}},[seen]);
 return phoneLost({...read,wallets,due,contacts,day,silosAt,swapAt});
}

const FACT={file:<FileCheck size={20}/>,pass:<KeyRound size={20}/>,since:<RefreshCw size={20}/>} as Record<string,React.ReactNode>;
/** Settings, "If I lose this phone". */
export function SiloPhoneLost({lost,ready,rows,onSave,onPractise,onOpen}:{lost:SiloLost;/** A wallet is open, so a file can be made or checked. */ready:boolean;rows:{id:'sol'|'xmr';name:string;word:string}[];onSave:()=>void;onPractise:()=>void;onOpen:(zone:'sol'|'xmr')=>void}){
 const why=siloWhy([!ready,'Open your wallets first.']),save=lost.action==='save';
 return <div className="silo-app-settings silo-lost">
  <section className="silo-lost-card" aria-labelledby="silo-lost-title"><div><h2 id="silo-lost-title">{lost.title}</h2><i aria-hidden="true">{lost.ok?<ShieldCheck size={26}/>:lost.action==='practise'?<Smartphone size={26}/>:<CircleAlert size={26}/>}</i></div><p>{lost.line}</p>
   {lost.action&&<button type="button" className="silo-lost-go" disabled={!ready} {...why} onClick={save?onSave:onPractise}>{save?'Save a new file':'Practise losing it'}</button>}
  </section>
  {lost.facts.length>0&&<ul className="silo-lost-facts" aria-label="What Silo has seen">{lost.facts.map(fact=><li key={fact.id} data-ok={fact.ok||undefined}><i aria-hidden="true">{FACT[fact.id]}</i><span><strong>{fact.title}</strong><small>{fact.line}</small></span>{fact.ok?<Check size={20} role="img" aria-label="Seen"/>:<CircleAlert size={20} role="img" aria-label="Needs you"/>}</li>)}
   <li><i aria-hidden="true"><MapPin size={20}/></i><span><strong>Where it is</strong><small>Only you know. Keep it somewhere that is not only this phone.</small></span></li></ul>}
  {lost.apart&&<p className="silo-lost-note" role="note">{lost.apart}</p>}
  {save&&lost.kind!=='unsaved'&&<SiloRows label="Practice" rows={[{icon:<Undo2 size={20}/>,title:'Practise losing it',sub:'Find the file, type the passphrase',onClick:onPractise}]}/>}
  <SiloRows label="One wallet at a time" rows={rows.map(row=>({icon:<SiloAssetIcon asset={row.id}/>,title:`${row.name} on its own`,sub:row.word,onClick:()=>onOpen(row.id)}))}/>
 </div>;
}

type Stage='find'|'save'|'lostfile'|'forgot'|'done';
/** The practice, `#settings/practice`. */
export function SiloLostPractice({start,wallets:here,onBack,onHome}:{start:'find'|'save';/** Wallet kinds that exist on this phone. */wallets:string[];onBack:()=>void;onHome:()=>void}){
 const wallets=useSiloFirstWallets(),parts=useSiloBackupParts(),shared=useSiloSharedPassphrase(),alive=useRef(true),passBox=useRef<HTMLDivElement>(null);
 const [stage,setStage]=useState<Stage>(start),[fresh,setFresh]=useState(false),[picked,setPicked]=useState<File|null>(null),[typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[slow,setSlow]=useState(false),[note,setNote]=useState('');
 const [wrong,setWrong]=useState<ReturnType<typeof lostTryWords>|null>(null),[result,setResult]=useState<{back:SiloFirstZone[];older:SiloFirstZone[];locked:string[];people:number}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const open=(parts?.registered??[]).filter((zone):zone is SiloFirstZone=>zone==='solana'||zone==='xmr'),locked=here.filter(zone=>(zone==='solana'||zone==='xmr')&&!open.includes(zone));
 const go=(next:Stage)=>{setNote('');setWrong(null);setStage(next);};
 async function save(){
  if(!parts||busy)return;setBusy(true);setNote('');
  const said=await saveSiloOneFile({parts,passphrase:shared.get(),alive:()=>alive.current,onSlow:setSlow,onNote:setNote});if(!alive.current)return;setBusy(false);
  if(said){setNote(said);return;}setPicked(null);setTyped('');setWrong(null);setFresh(true);setStage('find');
 }
 async function tryFile(){
  if(!picked||typed.length<12||busy||!open.length)return;const passphrase=typed;setBusy(true);setWrong(null);setNote('');
  const long=setTimeout(()=>{if(alive.current)setSlow(true);},2500),content=await readSiloFile(picked),back:SiloFirstZone[]=[],older:SiloFirstZone[]=[];let stop:SiloFirstVerdict|null=content&&typeof content==='object'?null:'file',at:SiloFirstZone|null=null;
  for(const zone of open){if(stop)break;const verdict=await wallets.get(zone)?.prove(content,passphrase)??'busy';if(verdict==='ok')back.push(zone);else if(verdict==='older'){back.push(zone);older.push(zone);}else{stop=verdict;at=zone;}}
  let people=0;if(!stop&&siloBackupHasContacts(content))try{people=(await openSiloBackupContacts(content,passphrase)).contacts.length;}catch{/* The wallets opened; the people are not counted. */}
  clearTimeout(long);if(!alive.current)return;setBusy(false);setSlow(false);setTyped('');
  if(stop){const words=lostTryWords(stop);setWrong(back.length&&at?{...words,hint:stop==='passphrase'?`${firstNames(back)} opened with it. ${FIRST_NAMES[at]} did not, so it may have its own passphrase.`:`${firstNames(back)} opened. ${FIRST_NAMES[at]} did not.`}:words);if(words.again==='file')setPicked(null);return;}
  setResult({back,older,locked,people});setStage('done');
 }
 const top=(label:string,back:()=>void)=><div className="silo-fr-top"><button type="button" className="silo-back" disabled={busy} onClick={back}><ChevronLeft size={18} aria-hidden="true"/>{label}</button><span className="silo-lost-tag">Practice. Nothing is erased</span></div>;
 const alert=note&&<p role="alert" className="silo-fr-alert"><SiloFaultText text={note}/></p>;
 const saveButton=<button type="button" className="silo-fr-go" disabled={busy||!open.length} {...siloWhy([busy,'One moment, still working.'],[!open.length,'Open your wallets first.'])} onClick={()=>void save()}>{busy?<><i className="silo-m-spin" aria-hidden="true"/>Making the file</>:<><Folder size={18} aria-hidden="true"/>Save a new file</>}</button>;
 const waiting=<p className="silo-fr-fine" role="status">{slow?'Monero is catching up, and this waits for it. It can take a few minutes.':stage==='lostfile'?'If the old file turns up, it still opens.':'Opens the iPhone\u2019s own Save screen.'}</p>;

 if(stage==='save'||stage==='lostfile')return <section className="silo-fr">{top(stage==='save'?'Back':'Practice',()=>stage==='save'?onBack():go('find'))}<SiloFirstTitle>{stage==='save'?'save a new file':'good thing you checked'}</SiloFirstTitle>
  <p>{stage==='save'?`One file with ${firstNames(open)||'your wallets'}, locked with your passphrase. Then see that it opens.`:'This phone still has everything, so make a fresh file now. Keep it somewhere you will find it.'}</p>
  <ul className="silo-lost-facts" aria-label="Good places for the file"><li><i aria-hidden="true"><Folder size={20}/></i><span><strong>Files or iCloud Drive</strong><small>On your other devices too. Apple keeps a copy, still locked</small></span></li><li><i aria-hidden="true"><Smartphone size={20}/></i><span><strong>Another phone or computer</strong><small>Send it to yourself</small></span></li><li><i aria-hidden="true"><BookUser size={20}/></i><span><strong>Someone you trust</strong><small>Give them the file, never the passphrase</small></span></li></ul>
  {locked.length>0&&<p className="silo-fr-note" role="note">{firstNames(locked)} is locked. Open it first, or it will not be in this file.</p>}{alert}<i className="silo-fr-air"/>
  <div className="silo-fr-foot">{saveButton}{waiting}</div></section>;
 if(stage==='forgot')return <section className="silo-fr" data-look="cream">{top('Practice',()=>go('find'))}<SiloFirstTitle>better today than then</SiloFirstTitle>
  <p>Without the passphrase the file stays shut. Silo cannot reset it, and nobody else can.</p><p>This phone still opens your wallets, so use that. Make a new wallet on another phone, with a passphrase you write down, and send your money there from here.</p><p>Try again first. Capitals and spaces count.</p><i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" onClick={()=>go('find')}>Try again</button><button type="button" className="silo-fr-go" data-quiet="" onClick={onHome}>Go to Home</button></div></section>;
 if(stage==='done'&&result){const words=lostResultWords(result);return <section className="silo-fr" data-look="cream"><div className="silo-fr-top"><span/><span className="silo-lost-tag">Practice. Nothing is erased</span></div><SiloFirstTitle>{words.title}</SiloFirstTitle><p>{words.say}</p>
  <ul className="silo-lost-back" aria-label={`In the file: ${words.holds}`}>{result.back.map(zone=><li key={zone} data-zone={zone}><SiloAssetIcon asset={zone==='solana'?'sol':'xmr'}/><span><strong>{FIRST_NAMES[zone]}</strong><small>{result.older.includes(zone)?'This wallet, before the last changes':'The same wallet as on this phone'}</small></span>{result.older.includes(zone)?<CircleAlert size={20} aria-hidden="true"/>:<Check size={20} aria-hidden="true"/>}</li>)}
   {result.people>0&&<li><i aria-hidden="true"><BookUser size={20}/></i><span><strong>Your people</strong><small>{result.people} saved</small></span><Check size={20} aria-hidden="true"/></li>}</ul>
  {words.left&&<p className="silo-fr-note" role="note">{words.left}</p>}<i className="silo-fr-air"/>
  <p className="silo-fr-fine">Silo cannot see where the file is. Keep it somewhere that is not only this phone.</p>
  <div className="silo-fr-foot">{result.older.length>0&&<button type="button" className="silo-fr-go" onClick={()=>go('save')}>Save a new file</button>}<button type="button" className="silo-fr-go" data-quiet={result.older.length>0?'':undefined} onClick={onBack}>Done</button></div></section>;}
 const title=wrong?wrong.title:fresh?'now open the new one':'pretend this is a new phone';
 return <section className="silo-fr" data-look="cream">{top('Back',()=>{setTyped('');onBack();})}<SiloFirstTitle>{title}</SiloFirstTitle>
  <p role={wrong?'alert':undefined}>{wrong?wrong.say:fresh?'Pick the file you just saved, from the place you saved it.':'Your old one is at the bottom of the sea. What do you do?'}</p>
  <ol className="silo-lost-steps">
   <li data-now={!picked||undefined}><label className="silo-fr-file"><i aria-hidden="true">{picked?<FileCheck size={20}/>:<Folder size={20}/>}</i><span><strong>{picked?picked.name:'Find the file'}</strong><small>{picked?'Picked. Not opened yet':'Where did you save it?'}</small></span><b aria-hidden="true">{picked?'Change':'Choose'}</b>
    <input type="file" accept="application/json,.json" aria-label={picked?`Change the file. Picked: ${picked.name}`:'Find the file'} disabled={busy} onChange={event=>{const next=event.target.files?.[0]??null;event.target.value='';if(next){setPicked(next);setWrong(null);setNote('');setTimeout(()=>passBox.current?.querySelector('input')?.focus({preventScroll:true}),60);}}}/></label></li>
   <li data-now={picked?'':undefined}>{picked?<div ref={passBox} className="silo-fr-field"><label htmlFor="silo-lost-pass">Type the passphrase</label><SiloSecretField id="silo-lost-pass" name="silo-lost-pass" value={typed} onChange={event=>setTyped(event.target.value)} autoComplete="off" disabled={busy} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void tryFile();}}}/></div>:<div className="silo-lost-later"><i aria-hidden="true"><KeyRound size={20}/></i><strong>Type the passphrase</strong></div>}</li>
   <li><div className="silo-lost-later"><i aria-hidden="true"><Check size={20}/></i><strong>See your wallets come back</strong></div></li></ol>
  {wrong?.hint&&<p className="silo-fr-say">{wrong.hint}</p>}{alert}<i className="silo-fr-air"/>
  <div className="silo-fr-foot">{slow&&<p className="silo-fr-fine" role="status">Monero is catching up, and this waits for it. It can take a few minutes.</p>}
   {picked&&<button type="button" className="silo-fr-go" disabled={busy||typed.length<12||!open.length} {...siloWhy([busy,'One moment, still working.'],[!open.length,'Open your wallets first.'],[typed.length<12,'Type the passphrase first. It has at least 12 characters.'])} onClick={()=>void tryFile()}>{busy?<><i className="silo-m-spin" aria-hidden="true"/>Opening it</>:'Open it'}</button>}
   <button type="button" className={picked?'silo-fr-link':'silo-fr-go'} data-quiet={picked?undefined:''} disabled={busy} onClick={()=>{setTyped('');go(picked?'forgot':'lostfile');}}>{picked?'I can\u2019t remember it':'I can\u2019t find it'}</button></div></section>;
}
