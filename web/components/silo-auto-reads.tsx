'use client';
import {useEffect,useRef} from 'react';
import {SILO_AUTO_READS_NOTICE_URL} from '@/lib/silo/auto-reads.mjs';
/** Automatic Solana loading (lib/silo/auto-reads.mjs): the line in the create, import and restore forms, the one-time note for a
 * wallet that was here before, and the switch in Settings. */
/** How long the note must be in view, on a visible page, before loading starts without an answer: time to read it and refuse. */
export const SILO_AUTO_READS_NOTE_MS=8000;
export function SiloAutoReadsLine({state}:{state:boolean|null}){
 return <p className="silo-hint" data-silo-auto-reads-line="">{state===false?'Automatic Solana loading is off on this device. You can turn it on in Settings.':'To show your Solana balance and activity, Silo asks its server for them using your public address. You can turn this off in Settings.'}</p>;
}
export function SiloAutoReadsNote({started,onShown,onKeep,onOff}:{started:boolean;onShown:()=>void;onKeep:()=>void;onOff:()=>void}){
 const root=useRef<HTMLElement>(null),shown=useRef(onShown);
 useEffect(()=>{shown.current=onShown;});
 useEffect(()=>{const element=root.current;if(started||!element||typeof IntersectionObserver==='undefined')return;// Without the observer only an answer starts loading.
  let inView=false,timer:ReturnType<typeof setTimeout>|null=null;
  const update=()=>{if(timer){clearTimeout(timer);timer=null;}if(inView&&document.visibilityState==='visible')timer=setTimeout(()=>shown.current(),SILO_AUTO_READS_NOTE_MS);};
  const observer=new IntersectionObserver(entries=>{const next=(entries.at(-1)?.intersectionRatio??0)>=.9;if(next!==inView){inView=next;update();}},{threshold:[0,.9]});
  observer.observe(element);document.addEventListener('visibilitychange',update);
  return()=>{if(timer)clearTimeout(timer);observer.disconnect();document.removeEventListener('visibilitychange',update);};},[started]);
 return <section ref={root} className="silo-choice" id="silo-auto-reads-note" aria-labelledby="silo-auto-reads-title"><h2 id="silo-auto-reads-title">Your Solana balance and activity load by themselves</h2>
  <p>While your wallet is open, Silo asks its server for them using your public address. Silo&apos;s server and Cloudflare, which runs it, see the address, your IP address and the time. Our server passes the address to Alchemy, the data provider, without your IP address. <a href={SILO_AUTO_READS_NOTICE_URL}>Privacy notice</a></p>
  <p role="status">{started?'Loading is on. You can turn it off here or later in Settings.':'Loading starts in a few seconds. You can turn it off here or later in Settings.'}</p>
  <div className="exposure-actions"><button type="button" className="silo-primary" onClick={onKeep}>OK</button><button type="button" onClick={onOff}>Turn off</button></div></section>;
}
/** Not told yet counts as on in the switch: that is what happens next unless it is turned off here. */
export function SiloAutoReadsSetting({state,unsaved=false,onChange}:{state:boolean|null;unsaved?:boolean;onChange:(enabled:boolean)=>void}){
 const on=state!==false;
 return <section id="silo-auto-reads-setting" className="exposure-panel silo-setting"><header className="sr-only"><h2>Automatic loading</h2></header><div className="silo-setting-body"><div className="silo-setting-row"><div><strong id="silo-auto-reads-label">Load Solana balance and activity</strong><p id="silo-auto-reads-help">{on?'On. While your wallet is open, Silo asks its server for them using your public address.':'Off. Your Solana balance and activity do not load by themselves. You can still check by hand on the Solana page.'}</p></div>
  <button type="button" role="switch" className="silo-switch" aria-checked={on} aria-labelledby="silo-auto-reads-label" aria-describedby="silo-auto-reads-help" onClick={()=>onChange(!on)}><i aria-hidden="true"/></button></div>
  {unsaved&&<p className="silo-fine" role="status">This device could not save your choice. It holds until you close or reload Silo.</p>}
  <p className="silo-fine">Silo&apos;s server and Cloudflare, which runs it, see the address, your IP address and the time. Our server passes the address to Alchemy, the data provider, without your IP address. This switch is for Solana only. <a href={SILO_AUTO_READS_NOTICE_URL}>Privacy notice</a></p></div></section>;
}
