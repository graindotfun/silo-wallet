'use client';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {useState} from 'react';
import {Check,FileDown} from 'lucide-react';
import {SiloSecretField} from './silo-secret-field';

/* Backup files are chosen first and their passphrase is asked for after (owner, 19 Dec 2026): a person picks the file they
   have, then types the passphrase that file was saved with. Nothing is checked or reported before they press the button,
   so no field shows an error before the person has reached it. The file and the typed passphrase go to `onSubmit` only;
   this component reads nothing from them and keeps nothing after it is closed. */
export function SiloFileThenPassphrase({name,chooseLabel='Choose backup file',passLabel='Passphrase of this backup',actionLabel,busy=false,disabled=false,onSubmit,onChosen}:{
 name:string;chooseLabel?:string;passLabel?:string;actionLabel:string;busy?:boolean;disabled?:boolean;
 onSubmit:(file:File,passphrase:string)=>void|Promise<unknown>;onChosen?:(file:File|null)=>void;
}){
 const [file,setFile]=useState<File|null>(null),[passphrase,setPassphrase]=useState('');
 const choose=(next:File|null)=>{setFile(next);setPassphrase('');onChosen?.(next);};
 const ready=Boolean(file)&&passphrase.length>=12&&!busy&&!disabled;
 const submit=()=>{if(!ready||!file)return;const typed=passphrase;setPassphrase('');void onSubmit(file,typed);};
 if(!file)return <label className="silo-file silo-file-first" data-step="file"><FileDown size={20} aria-hidden="true"/><span>{chooseLabel}</span>
  <input type="file" accept="application/json,.json" disabled={busy||disabled} onChange={event=>{choose(event.target.files?.[0]??null);event.target.value='';}}/></label>;
 return <div className="silo-file-then-pass" data-step="passphrase">
  <div className="silo-file-chosen"><span className="silo-file-ok" aria-hidden="true"><Check size={15}/></span><span className="silo-file-name">{file.name}</span>
   <button type="button" className="silo-textlink" disabled={busy} onClick={()=>choose(null)}>Change</button></div>
  <label>{passLabel}<SiloSecretField name={`${name}-passphrase`} value={passphrase} onChange={event=>setPassphrase(event.target.value)} autoComplete="current-password" autoFocus disabled={busy}
   onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();submit();}}}/></label>
  <button type="button" className="silo-primary" disabled={!ready} {...siloWhy([busy,'One moment, still working.'],[passphrase.length<12,'Type the passphrase of this backup first.'])} onClick={submit}>{actionLabel}</button>
 </div>;
}
