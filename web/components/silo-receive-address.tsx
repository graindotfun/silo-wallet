'use client';
import {useMemo,useState} from 'react';
import {SiloAddressText} from './silo-address-text';
import {useSiloCopied} from './silo-button-feel';
import {Check,Copy,Share} from 'lucide-react';
import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {siloReceiveCopy} from '@/lib/silo/receive-copy.mjs';
import {siloReceiveQr} from '@/lib/silo/receive-qr.mjs';
export function SiloReceiveAddress({address,asset,network,note}:{address:string;asset:string;network:string;note?:string}){
 const qr=useMemo(()=>{try{return siloReceiveQr(address);}catch{return null;}},[address]);
 const [copied,setCopied]=useSiloCopied(false as boolean),[copyError,setCopyError]=useState(false);
 async function copy(){try{await navigator.clipboard.writeText(address);setCopied(true);setCopyError(false);}catch{setCopied(false);setCopyError(true);}}
 if(siloInApp()){const words=siloReceiveCopy(asset,network,note);
  // The iPhone app: one screen without scrolling (owner, 23 Dec 2026). The whole address stays on the screen; only words were cut.
  return <section className="silo-receive" data-app="" aria-label={`${asset} receive address`}>
   <p className="silo-receive-what">{words.name} address{words.test&&<span className="silo-receive-test">Test network</span>}</p>
   {qr&&<div className="silo-qr-tile"><svg role="img" aria-label={`${asset} receive address QR code`} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="white"/><path d={qr.path} fill="black"/></svg></div>}
   <SiloAddressText address={address}/>
   <p className="silo-receive-hint" role="note">{words.hint}</p>
   <div className="silo-receive-acts"><button type="button" data-main="" data-copied={copied||undefined} onClick={()=>void copy()}>{copied?<Check size={18} aria-hidden="true"/>:<Copy size={18} aria-hidden="true"/>}{copied?'Copied':'Copy address'}</button>
    {typeof navigator.share==='function'&&<button type="button" onClick={()=>{void navigator.share({text:address}).catch(()=>{/* Closed without sharing. */});}}><Share size={18} aria-hidden="true"/>Share</button>}</div>
   <span className="sr-only" role="status">{copied?'Receive address copied.':''}</span>
   {copyError&&<p className="silo-receive-hint" role="status">Copy is unavailable. Select the address above.</p>}
  </section>;}
 return <section className="silo-receive" aria-label={`${asset} receive address`}>
  <p>Receive {asset} · {network}</p>
  {qr&&<div className="silo-qr-tile"><svg role="img" aria-label={`${asset} receive address QR code`} width="176" height="176" viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="white"/><path d={qr.path} fill="black"/></svg></div>}
  <SiloAddressText address={address}/>
  <button type="button" data-copied={copied||undefined} onClick={()=>void copy()}>{copied?<Check size={17} aria-hidden="true"/>:<Copy size={17} aria-hidden="true"/>}{copied?'Address copied':'Copy receive address'}</button><span className="sr-only" role="status">{copied?'Receive address copied to the clipboard.':''}</span>
  {copyError&&<p role="status">Copy is unavailable. Select and copy the address above.</p>}
  {note&&<p className="exposure-note" role="note">{note}</p>}
  <p className="exposure-note">Use only the displayed network. This QR contains the receive address; scanning it does not send a payment.</p>
 </section>;
}
