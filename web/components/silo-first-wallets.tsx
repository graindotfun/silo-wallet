'use client';
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {firstPending} from '@/lib/silo/first-run.mjs';
/** How the one first-run path (iPhone app, idea 3) reaches the wallets that are already on the page. Each wallet offers its OWN create, restore and backup check
 * here; nothing in this file makes a key, seals, decrypts or stores anything, and a passphrase only passes through as an argument. */
export type SiloFirstZone='solana'|'xmr';
/** 'ok', or why not: the passphrase (or a damaged file), a file without this wallet, a file of another wallet, a file of this wallet that is behind it, still
 * working, or not readable. */
export type SiloFirstVerdict='ok'|'passphrase'|'missing'|'different'|'older'|'busy'|'file';
export type SiloFirstWallet={
 /** Makes this wallet with the passphrase. '' when it is open, else the wallet's own message. */
 make:(passphrase:string)=>Promise<string>;
 /** Brings this wallet back from a parsed backup file. '' when it is open, else the wallet's own message. */
 restore:(file:unknown,passphrase:string)=>Promise<string>;
 /** The wallet's own backup check on a file the person picked. */
 prove:(file:unknown,passphrase:string)=>Promise<SiloFirstVerdict>;
};
type First={active:boolean;zones:SiloFirstZone[];get:(zone:SiloFirstZone)=>SiloFirstWallet|null;offer:(zone:SiloFirstZone,wallet:SiloFirstWallet)=>()=>void;/** True from the first step until the file is proven: Monero waits with its first sync, so the file cannot go out of date in between. */hold:boolean;setHold:(on:boolean)=>void};
const inert:First={active:false,zones:[],get:()=>null,offer:()=>()=>{},hold:false,setHold:()=>{}};
const Context=createContext<First>(inert);
export const useSiloFirstWallets=()=>useContext(Context);
export function SiloFirstWalletsProvider({children}:{children:ReactNode}){
 const wallets=useRef(new Map<SiloFirstZone,SiloFirstWallet>()),[zones,setZones]=useState<SiloFirstZone[]>([]),[hold,setHold]=useState(()=>typeof window!=='undefined'&&firstPending(window.localStorage));
 const get=useCallback((zone:SiloFirstZone)=>wallets.current.get(zone)??null,[]);
 const offer=useCallback((zone:SiloFirstZone,wallet:SiloFirstWallet)=>{const list=()=>(['solana','xmr'] as const).filter(id=>wallets.current.has(id));
  wallets.current.set(zone,wallet);setZones(list());return()=>{if(wallets.current.get(zone)===wallet){wallets.current.delete(zone);setZones(list());}};},[]);
 const value=useMemo(()=>({active:true,zones,get,offer,hold,setHold}),[zones,get,offer,hold]);
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
/** A wallet offers its newest functions while `allowed`. Only a wallet inside the provider and named here takes part. */
export function useSiloFirstOffer(zone:SiloFirstZone|null,allowed:boolean,wallet:SiloFirstWallet){
 const {active,offer}=useSiloFirstWallets(),latest=useRef(wallet);
 useEffect(()=>{latest.current=wallet;});
 useEffect(()=>{if(!active||!zone||!allowed)return;return offer(zone,{make:p=>latest.current.make(p),restore:(f,p)=>latest.current.restore(f,p),prove:(f,p)=>latest.current.prove(f,p)});},[active,zone,allowed,offer]);
}
/** One frame and a little, so a message a wallet just set is on its newest render. */
export const siloSettle=()=>new Promise<void>(resolve=>setTimeout(resolve,60));
