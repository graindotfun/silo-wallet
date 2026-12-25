'use client';
import {attachSiloContacts} from '@/lib/silo/contacts-backup.mjs';
import {readSiloContacts} from '@/lib/silo/contacts.mjs';
import {prepareSiloBackupDownload,startSiloBackupSave,type SiloBackupParts} from './silo-backup-parts';
// The one file, saved from a screen that is not a wallet's own page (iPhone app: the first five minutes and "If I lose this phone"). It collects the same
// combined file the wallets always save; nothing is sealed here except the saved people, exactly as in the wallet's own backup.
const MAX_FILE=192*1024*1024;
export const readSiloFile=async(file:File):Promise<unknown>=>{if(file.size>MAX_FILE)return null;try{return JSON.parse(await file.text());}catch{return null;}};
/** Makes the file and hands it to the phone's Save screen. '' only when the phone reports it written, else a sentence for the person. */
export async function saveSiloOneFile({parts,passphrase,alive,onSlow,onNote}:{parts:SiloBackupParts;passphrase:string;alive:()=>boolean;onSlow:(slow:boolean)=>void;onNote:(note:string)=>void}):Promise<string>{
 try{
  const startedAt=Date.now(),now=parts.snapshot(),lead=now.open[0],source=lead&&parts.sources()[lead];if(!lead||!source)throw Error('locked');
  const long=setTimeout(()=>{if(alive())onSlow(true);},2500);let exported;try{exported=await parts.exportWith(lead,await source.envelope(),now.open,now.revision);}finally{clearTimeout(long);if(alive())onSlow(false);}
  const people=readSiloContacts(localStorage).contacts;
  if(people.length&&passphrase)try{exported={...exported,file:await attachSiloContacts(exported.file,people,passphrase) as typeof exported.file};}catch{if(alive())onNote('The file is saved without your people. Add them from Settings, People.');}
  if(!alive())return '';
  return await new Promise<string>(resolve=>{startSiloBackupSave(prepareSiloBackupDownload({...exported,startedAt}),{saved:()=>resolve(''),failed:resolve});});
 }catch(failure){return (failure as {siloExport?:string}|null)?.siloExport&&failure instanceof Error?failure.message:'The file could not be made. Your wallets are unchanged. Try again.';}
}
