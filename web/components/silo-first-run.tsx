'use client';
import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {ChevronLeft,FileCheck,Folder} from 'lucide-react';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {firstFileWords,firstNames,firstPassphrase,firstPending,firstProofWords,setFirstPending,FIRST_NAMES} from '@/lib/silo/first-run.mjs';
import {siloBackupEnvelopeZone,isSiloUnifiedBackup} from '@/lib/silo/unified-backup.mjs';
import {noteSiloFileCheck,useSiloBackupParts} from './silo-backup-parts';
import {readSiloFile,saveSiloOneFile} from './silo-one-file';
import {useSiloSharedPassphrase} from './silo-shared-passphrase';
import {useSiloFirstWallets,type SiloFirstVerdict,type SiloFirstZone} from './silo-first-wallets';
import {SiloAssetIcon} from './silo-asset-icon';
import {SiloCustodyNote} from './silo-custody-note';
import {SiloFaultText} from './silo-fault-text';
import {SiloSecretField} from './silo-secret-field';
// The first five minutes (iPhone app, owner, 23 Dec 2026, idea 3): one passphrase, both wallets, one file, proven, then the address. This screen makes no key and
// seals nothing: it runs the wallets' own create, restore and backup check in order and collects the same combined file they always save.
export type SiloFirstStep='pass'|'making'|'trouble'|'save'|'prove'|'done'|'restore'|'restoring';
const SLOW_MS=30000;
const icon=(zone:string)=>zone==='solana'?'sol':'xmr';
const orange:SiloFirstStep[]=['pass','making','trouble','restore','restoring'];
export const siloFirstLook=(step:SiloFirstStep)=>orange.includes(step)?'orange':'dark';

function Top({step,back,onBack}:{step:number;back?:string;onBack?:()=>void}){
 return <div className="silo-fr-top">{back&&onBack?<button type="button" className="silo-back" onClick={onBack}><ChevronLeft size={18} aria-hidden="true"/>{back}</button>:<span/>}{step>0&&<span className="silo-fr-steps" role="img" aria-label={`Step ${step} of 4`}>{[1,2,3,4].map(n=><i key={n} data-on={n<=step||undefined}/>)}</span>}</div>;
}
/** A screen's own headline. It takes the focus, so VoiceOver reads the new step. */
export function SiloFirstTitle({children}:{children:string}){
 const ref=useRef<HTMLHeadingElement>(null);useEffect(()=>{ref.current?.focus({preventScroll:true});scrollTo(0,0);},[children]);
 return <h1 ref={ref} tabIndex={-1}>{children}<span className="silo-stop" aria-hidden="true">.</span></h1>;
}
const Coins=({zones}:{zones:SiloFirstZone[]})=><span className="silo-fr-coins" aria-hidden="true">{zones.map(zone=><SiloAssetIcon key={zone} asset={icon(zone)}/>)}</span>;

export function SiloFirstRun({step,setStep,resumed,test,disclosure,onReceive,onHome,onOtherWays}:{step:SiloFirstStep;setStep:(next:SiloFirstStep|null)=>void;/** Opened from the reminder on Home, for a person who stopped before the file was proven: Back leads there. */resumed:boolean;test:boolean;/** The line about automatic Solana loading, said before a wallet is made. */disclosure:ReactNode;onReceive:()=>void;onHome:()=>void;onOtherWays:()=>void}){
 const wallets=useSiloFirstWallets(),shared=useSiloSharedPassphrase(),parts=useSiloBackupParts();
 const [value,setValue]=useState(''),[again,setAgain]=useState(''),[trouble,setTrouble]=useState(''),[slow,setSlow]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[waiting,setWaiting]=useState(false);
 const [picked,setPicked]=useState<File|null>(null),[typed,setTyped]=useState(''),[wrong,setWrong]=useState<ReturnType<typeof firstProofWords>|null>(null),[proved,setProved]=useState<SiloFirstZone[]>([]),[left,setLeft]=useState('');
 const alive=useRef(true),run=useRef(0),{setHold}=wallets;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // From here until the file is proven Monero holds its first sync, so the saved file stays the current one.
 useEffect(()=>{setHold(step!=='done');return()=>setHold(firstPending(localStorage));},[step,setHold]);
 const open=(parts?.registered??[]).filter((zone):zone is SiloFirstZone=>zone==='solana'||zone==='xmr'),wanted=wallets.zones.length>open.length?wallets.zones:open;
 // If Silo locks in the middle, the unlock screen takes over; the reminder on Home leads back to this file (silo-overview.tsx).
 const empty=(step==='save'||step==='prove'||step==='trouble')&&open.length===0;
 useEffect(()=>{if(!empty)return;const timer=setTimeout(()=>setStep(null),500);return()=>clearTimeout(timer);},[empty,setStep]);
 const words=firstPassphrase(value,again),file=firstFileWords(open,wanted.includes('xmr')?wanted:[...wanted,...(trouble?['xmr' as const]:[])]);
 const forget=()=>{setValue('');setAgain('');setTyped('');};

 async function makeMonero(passphrase:string){
  const mine=++run.current,monero=wallets.get('xmr');if(!monero){setStep('save');return;}
  setSlow(false);setTrouble('');setStep('making');const timer=setTimeout(()=>{if(alive.current&&mine===run.current)setSlow(true);},SLOW_MS);
  const failed=await monero.make(passphrase);clearTimeout(timer);if(!alive.current||mine!==run.current)return;
  if(failed){setTrouble(failed);setStep('trouble');}else setStep('save');
 }
 async function make(){
  if(!words.ok||busy)return;const passphrase=value,solana=wallets.get('solana');if(!solana)return;
  setNote('');setTrouble('');setBusy(true);setStep('making');const failed=await solana.make(passphrase);if(!alive.current)return;setBusy(false);
  if(failed){setNote(failed);setStep('pass');return;}
  setFirstPending(localStorage,true);forget();await makeMonero(passphrase);
 }
 const without=()=>{run.current++;setTrouble(current=>current||'Monero was not ready.');setStep('save');};
 async function save(){
  if(!parts||busy)return;setBusy(true);setNote('');
  const said=await saveSiloOneFile({parts,passphrase:shared.get(),alive:()=>alive.current,onSlow:setWaiting,onNote:setNote});
  if(!alive.current)return;setBusy(false);
  // The step is done only when the phone reports the file written.
  if(said)setNote(said);else{setPicked(null);setTyped('');setWrong(null);setStep('prove');}
 }
 async function prove(){
  if(!picked||typed.length<12||busy)return;const passphrase=typed,typedDiffers=Boolean(shared.get())&&shared.get()!==passphrase;setBusy(true);setWrong(null);
  const content=await readSiloFile(picked),done:SiloFirstZone[]=[];let verdict:SiloFirstVerdict=content&&typeof content==='object'?'ok':'file';
  for(const zone of open){if(verdict!=='ok')break;verdict=await wallets.get(zone)?.prove(content,passphrase)??'busy';if(verdict==='ok')done.push(zone);}
  if(!alive.current)return;setBusy(false);
  if(verdict!=='ok'||!done.length){const next=firstProofWords(verdict,{typedDiffers});setWrong(next);setTyped('');if(next.again==='file')setPicked(null);return;}
  setFirstPending(localStorage,false);setTyped('');setProved(done);setStep('done');
 }
 async function restore(){
  if(!picked||typed.length<12||busy)return;const passphrase=typed;setBusy(true);setNote('');setStep('restoring');
  const content=await readSiloFile(picked),held=isSiloUnifiedBackup(content)?Object.keys((content as {parts?:Record<string,unknown>}).parts??{}):[siloBackupEnvelopeZone(content)?.zone??''],mine=wallets.zones.filter(zone=>held.includes(zone));
  const back:SiloFirstZone[]=[];let failed=mine.length?'':'That file is not a Silo backup this app can open here.';
  for(const zone of mine){const problem=await wallets.get(zone)?.restore(content,passphrase)??'Not ready yet. Try again.';if(!alive.current)return;if(problem){failed=`${FIRST_NAMES[zone]}: ${problem}`;if(!back.length)break;}else{back.push(zone);noteSiloFileCheck(zone,'ok');}}
  if(!alive.current)return;setBusy(false);setTyped('');
  if(!back.length){setNote(failed);setStep('restore');return;}
  setFirstPending(localStorage,false);
  // A wallet that did not come back keeps its own page; what did come back is open now.
  const more=held.filter(zone=>zone&&!back.includes(zone as SiloFirstZone)&&!mine.includes(zone as SiloFirstZone));if(!failed&&more.length)failed=`${firstNames(more)}: in this file too. Bring it back from its own page.`;
  setPicked(null);if(failed){setProved(back);setLeft(failed);setStep('done');}else{setStep(null);onHome();}
 }
 const pick=(label:string,help:string)=><label className="silo-fr-file"><i aria-hidden="true">{picked?<FileCheck size={20}/>:<Folder size={20}/>}</i><span><strong>{picked?picked.name:label}</strong><small>{picked?'Picked from this phone':help}</small></span><b aria-hidden="true">{picked?'Change':'Choose'}</b>
  <input type="file" accept="application/json,.json" aria-label={picked?`Change the file. Picked: ${picked.name}`:label} disabled={busy} onChange={event=>{const next=event.target.files?.[0]??null;event.target.value='';if(next){setPicked(next);setWrong(null);setNote('');}}}/></label>;
 const secret=(label:string)=><label className="silo-fr-field"><span>{label}</span><SiloSecretField name="silo-first-check" value={typed} onChange={event=>setTyped(event.target.value)} autoComplete="current-password" disabled={busy} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void(step==='prove'?prove():restore());}}}/></label>;
 const whyFile=siloWhy([busy,'One moment, still working.'],[!picked,'Choose the file first.'],[typed.length<12,'Type the passphrase first.']);
 const alert=note&&<p role="alert" className="silo-fr-alert"><SiloFaultText text={note}/></p>;

 if(step==='pass')return <section className="silo-fr" data-look="orange"><Top step={1} back="Back" onBack={()=>{forget();setStep(null);}}/><SiloFirstTitle>pick a passphrase</SiloFirstTitle>
  <p>One for both wallets and your backup file.</p>
  <div className="silo-fr-meter" aria-hidden="true"><i style={{'--fill':words.fill} as CSSProperties}/><b data-on={words.word&&value.length>=8||undefined}>{words.word}</b></div>
  <form className="silo-fr-form" onSubmit={event=>{event.preventDefault();void make();}}>
   <label className="silo-fr-field"><span>Passphrase, at least 12 characters</span><SiloSecretField name="silo-first-passphrase" value={value} onChange={event=>setValue(event.target.value)} autoComplete="new-password"/></label>
   <label className="silo-fr-field"><span>Once more</span><SiloSecretField name="silo-first-passphrase-again" value={again} onChange={event=>setAgain(event.target.value)} autoComplete="new-password"/></label>
   <p className="silo-fr-say" role="status">{words.say}</p>{alert}
   <div className="silo-fr-facts"><SiloCustodyNote testKey={test} extra={wallets.zones.includes('xmr')?'Making Monero needs a connection: a Monero node sees your IP address and when you connect, never your keys.':undefined}/>{disclosure}</div>
   <button type="submit" className="silo-fr-go" disabled={!words.ok} {...siloWhy([!words.ok,words.say])}>Make my silo</button>
  </form></section>;
 if(step==='making'||step==='restoring')return <section className="silo-fr" data-look="orange" data-middle=""><div className="silo-fr-drop" aria-hidden="true"><i><SiloAssetIcon asset="sol"/></i><i><SiloAssetIcon asset="xmr"/></i><img src="/brand/silo-logo-on-orange.svg" alt="" width={230} height={80}/></div>
  <SiloFirstTitle>{step==='making'?'making your silo':'bringing it back'}</SiloFirstTitle><p role="status">{open.includes('solana')?'Solana is ready. Now Monero, which can take a moment.':'Your keys are made and locked on this phone.'}</p>
  {step==='making'&&slow&&<div className="silo-fr-foot"><p className="silo-fr-fine">Monero is slow to answer. You can wait, or add it later.</p><button type="button" className="silo-fr-go" data-quiet="" onClick={without}>Go on with Solana only</button></div>}</section>;
 if(step==='trouble')return <section className="silo-fr" data-look="orange"><Top step={1}/><SiloFirstTitle>monero isn&rsquo;t ready</SiloFirstTitle>
  <p>Your Solana wallet is made and safe on this phone. Making Monero did not finish, and nothing was lost.</p><p className="silo-fr-note"><SiloFaultText text={trouble}/></p><i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" onClick={()=>void makeMonero(shared.get())}>Try Monero again</button><button type="button" className="silo-fr-go" data-quiet="" onClick={without}>Go on with Solana only</button><p className="silo-fr-fine">You can add Monero later from Home. Then save a new file.</p></div></section>;
 if(step==='save')return <section className="silo-fr"><Top step={2} back={resumed?'Home':undefined} onBack={()=>{setStep(null);onHome();}}/><SiloFirstTitle>save your one file</SiloFirstTitle>
  <p>This file and your passphrase bring back {file.holds||'your wallet'} on another phone. Keep it somewhere that is not only on this phone.</p>
  <div className="silo-fr-paper"><Coins zones={open}/><strong>silo backup</strong><small>{file.holds}. Locked with your passphrase.</small></div>
  <div className="silo-fr-foot">{file.missing&&<p className="silo-fr-note" role="note">{file.missing}</p>}{alert}<button type="button" className="silo-fr-go" disabled={busy} {...siloWhy([busy,'One moment, still working.'])} onClick={()=>void save()}>{busy?<><i className="silo-m-spin" aria-hidden="true"/>Making the file</>:<><Folder size={18} aria-hidden="true"/>Save the file</>}</button><p className="silo-fr-fine" role="status">{waiting?'Monero is catching up, and the file waits for it. This can take a few minutes.':'Opens the iPhone\u2019s own Save screen.'}</p></div></section>;
 if(step==='prove')return <section className="silo-fr"><Top step={3} back="Back" onBack={()=>{if(busy)return;setWrong(null);setNote('');setStep('save');}}/><SiloFirstTitle>{wrong?wrong.title:'now prove it opens'}</SiloFirstTitle>
  <p role={wrong?'alert':undefined}>{wrong?wrong.say:'Pick the file you just saved and type your passphrase. If it opens now, it opens when you need it.'}</p>
  <div className="silo-fr-form">{pick('Choose the file','Look where you saved it')}{secret('Your passphrase')}{wrong?.hint&&<p className="silo-fr-say">{wrong.hint}</p>}{alert}</div><i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" disabled={busy||!picked||typed.length<12} {...whyFile} onClick={()=>void prove()}>{busy?<><i className="silo-m-spin" aria-hidden="true"/>Opening it</>:wrong?'Try again':'Open it'}</button>{wrong&&<button type="button" className="silo-fr-link" disabled={busy} onClick={()=>{setWrong(null);setStep('save');}}>Save the file again</button>}</div></section>;
 if(step==='done'&&left)return <section className="silo-fr"><Top step={0}/><SiloFirstTitle>almost all back</SiloFirstTitle><p>{firstNames(proved)} is open on this phone. Something in the file still needs you.</p><p className="silo-fr-note" role="note"><SiloFaultText text={left}/></p><i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" onClick={()=>{setStep(null);onHome();}}>Go to Home</button></div></section>;
 if(step==='done')return <section className="silo-fr"><Top step={4}/><SiloFirstTitle>it opens</SiloFirstTitle>
  <p>If this phone is lost, that file and your passphrase bring back {firstNames(proved)}. Make sure the file is also somewhere else.</p><i className="silo-fr-air"/>
  <div className="silo-fr-pair">{proved.map(zone=><div key={zone} className="silo-fr-card" data-zone={zone}><SiloAssetIcon asset={icon(zone)}/><span><strong>{FIRST_NAMES[zone]}</strong><small>{zone==='solana'?'Ready. Public.':'Ready. Private.'}</small></span></div>)}</div>
  {!proved.includes('xmr')&&<p className="silo-fr-note" role="note">Monero is not here yet. Add it from Home, then save a new file.</p>}<i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" onClick={()=>{setStep(null);onReceive();}}>Get my first money</button><button type="button" className="silo-fr-go" data-quiet="" onClick={()=>{setStep(null);onHome();}}>Look around</button></div></section>;
 return <section className="silo-fr" data-look="orange"><Top step={0} back="Back" onBack={()=>{forget();setPicked(null);setNote('');setStep(null);}}/><SiloFirstTitle>welcome back</SiloFirstTitle>
  <p>Pick your Silo file and type its passphrase. Every wallet in the file comes back together.</p>
  <div className="silo-fr-form">{pick('Choose the file','A backup you saved from Silo')}{secret('Its passphrase')}{alert}<div className="silo-fr-facts">{wallets.zones.includes('xmr')&&<p className="silo-hint">Monero opens through a Monero node, which sees your IP address and when you connect, never your keys.</p>}{disclosure}</div></div><i className="silo-fr-air"/>
  <div className="silo-fr-foot"><button type="button" className="silo-fr-go" disabled={busy||!picked||typed.length<12} {...whyFile} onClick={()=>void restore()}>Bring it back</button><button type="button" className="silo-fr-link" onClick={()=>{forget();setStep(null);onOtherWays();}}>I have something else</button></div></section>;
}
