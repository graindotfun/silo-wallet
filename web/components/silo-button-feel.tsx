'use client';
import {useCallback,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {Plus} from 'lucide-react';
import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {installSiloButtonFeel,siloHaptic,SILO_COPIED_MS} from '@/lib/silo/button-feel.mjs';

/* The React side of how buttons feel in the iPhone app (lib/silo/button-feel.mjs). Presentation only. */

/** Mounted once, in the app only: hold, slide, "why is it grey" and the buzzes. */
export function SiloButtonFeel(){useEffect(()=>installSiloButtonFeel(document),[]);return null;}

/** "Copied" for a moment, then the button is itself again. On the web the word stays, as before. */
export function useSiloCopied<T extends string|boolean>(none:T):[T,(next:T)=>void]{
 const [copied,setCopied]=useState<T>(none),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const mark=useCallback((next:T)=>{clearTimeout(timer.current);setCopied(next);if(next&&siloInApp()){siloHaptic('success');timer.current=setTimeout(()=>setCopied(none),SILO_COPIED_MS);}},[none]);
 return [copied,mark];
}

export type SiloPlusChoice={id:string;label:string;icon:ReactNode;onPick:()=>void};
/** A plus that opens into a few named choices, right under the finger. */
export function SiloPlusMenu({label,choices}:{label:string;choices:SiloPlusChoice[]}){
 const id=useId(),[open,setOpen]=useState(false),[up,setUp]=useState(false),root=useRef<HTMLDivElement>(null),opener=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);opener.current?.focus();}};addEventListener('keydown',key);return()=>removeEventListener('keydown',key);},[open]);
 return <div className="silo-plus" ref={root} data-open={open||undefined} data-up={up||undefined}>
  {open&&<div className="silo-plus-scrim" aria-hidden="true" onClick={()=>setOpen(false)}/>}
  <button ref={opener} type="button" className="silo-m-pill silo-plus-go" aria-expanded={open} aria-controls={id} onClick={()=>{siloHaptic('light');const box=opener.current?.getBoundingClientRect();if(!open&&box)setUp(box.bottom+choices.length*60+96>innerHeight);/* no room under it (the bar floats there): the choices grow upwards */setOpen(!open);}}><Plus size={16} aria-hidden="true"/>{open?'Close':label}</button>
  <div id={id} className="silo-plus-list" role="group" aria-label={label} inert={!open}>{choices.map((choice,index)=><button key={choice.id} type="button" style={{['--i' as string]:index}} onClick={()=>{setOpen(false);choice.onPick();}}><i aria-hidden="true">{choice.icon}</i>{choice.label}</button>)}</div>
 </div>;
}
