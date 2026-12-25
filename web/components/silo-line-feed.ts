'use client';
import {useEffect,useRef} from 'react';
import {publishSiloLine,type SiloLineEntry} from '@/lib/silo/line-feed.mjs';
/** A swap panel shares its own start form with the line (iPhone app). Display only: a new entry is published only when something shown
 * changed, and the buttons always call the panel's latest functions, so nothing here can start a swap the panel would not start. */
export function SiloLineFeed({dir,entry,onAmount,onQuote,onSwap,onClear}:{dir:'sol-xmr'|'xmr-sol';entry:Omit<SiloLineEntry,'setAmount'|'getQuote'|'swap'|'clear'>;onAmount:(value:string)=>void;onQuote:()=>void;onSwap:()=>void;onClear:(swapId:string)=>void}){
 const latest=useRef({onAmount,onQuote,onSwap,onClear}),shown=JSON.stringify(entry);
 useEffect(()=>{latest.current={onAmount,onQuote,onSwap,onClear};});
 useEffect(()=>{publishSiloLine(dir,{...JSON.parse(shown),setAmount:value=>latest.current.onAmount(value),getQuote:()=>latest.current.onQuote(),swap:()=>latest.current.onSwap(),clear:id=>latest.current.onClear(id)});},[dir,shown]);
 useEffect(()=>()=>publishSiloLine(dir,null),[dir]);
 return null;
}
