'use client';
import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';

/* The app Home's money, as tiles in each asset's own colour (owner, 21 Dec 2026, prototype M14). A tap opens the wallet out of
   the tile. A tile can also be picked up (long press, or a mouse drag) and dropped: on another tile, on Send or on Receive.
   Presentation only: a drop only opens a screen that already exists; no amount, address, key or transaction is chosen here.
   Everything a drop does also has a plain button, so nothing needs a drag. */

export type SiloHomeTile={id:string;name:string;fill:string;ink:string;icon:ReactNode;big:ReactNode;small:ReactNode;into?:string};
type Drop={kind:'tile';id:string}|{kind:'send'}|{kind:'receive'};
const HINT_KEY='silo-home-drag-hint-done';
const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const hintDone=()=>{try{return localStorage.getItem(HINT_KEY)==='1';}catch{return true;}};
const hintChanged=(changed:()=>void)=>{addEventListener('silo-home-drag-hint',changed);return()=>removeEventListener('silo-home-drag-hint',changed);};

export function SiloHomeTiles({tiles,canDropOn,onOpen,onDrop,sendId,receiveId,heading,aside}:{tiles:SiloHomeTile[];canDropOn:(from:string,to:string)=>boolean;onOpen:(id:string)=>void;onDrop:(from:string,drop:Drop)=>void;sendId:string;receiveId:string;heading:string;aside?:ReactNode}){
 const grid=useRef<HTMLDivElement>(null),[held,setHeld]=useState<string|null>(null),[over,setOver]=useState<string|null>(null),hint=!useSyncExternalStore(hintChanged,hintDone,()=>true);
 const drag=useRef<{id:string;ghost:HTMLElement;dx:number;dy:number;drop:Drop|null;target:Element|null}|null>(null),dragged=useRef(false);
 const pairs=tiles.some(a=>tiles.some(b=>a.id!==b.id&&canDropOn(a.id,b.id)));
 const finish=()=>{const d=drag.current;if(!d)return;drag.current=null;d.target?.removeAttribute('data-drop-over');document.documentElement.removeAttribute('data-silo-dragging');setHeld(null);setOver(null);return d;};
 const move=(x:number,y:number)=>{const d=drag.current;if(!d)return;d.ghost.style.left=`${x-d.dx}px`;d.ghost.style.top=`${y-d.dy}px`;
  const el=document.elementFromPoint(x,y),tile=el?.closest('[data-silo-tile]') as HTMLElement|null,send=el?.closest(`#${sendId}`),receive=el?.closest(`#${receiveId}`);
  const drop:Drop|null=tile&&tile.dataset.siloTile!==d.id&&canDropOn(d.id,tile.dataset.siloTile as string)?{kind:'tile',id:tile.dataset.siloTile as string}:send?{kind:'send'}:receive?{kind:'receive'}:null;
  const target=drop?.kind==='tile'?tile:drop?.kind==='send'?send??null:drop?.kind==='receive'?receive??null:null;
  if(target!==d.target){d.target?.removeAttribute('data-drop-over');target?.setAttribute('data-drop-over','');d.target=target;d.drop=drop;d.ghost.toggleAttribute('data-small',Boolean(drop&&drop.kind!=='tile'));setOver(drop?.kind==='tile'?drop.id:drop?.kind??null);}};
 const lift=(id:string,el:HTMLElement,x:number,y:number)=>{const box=el.getBoundingClientRect(),ghost=el.cloneNode(true) as HTMLElement;ghost.removeAttribute('data-silo-tile');ghost.className='silo-tile silo-tile-ghost';ghost.setAttribute('aria-hidden','true');
  ghost.style.width=`${box.width}px`;ghost.style.height=`${box.height}px`;document.body.appendChild(ghost);
  drag.current={id,ghost,dx:x-box.left,dy:y-box.top,drop:null,target:null};document.documentElement.setAttribute('data-silo-dragging','');setHeld(id);move(x,y);};
 const drop=()=>{const d=finish();if(!d)return;dragged.current=true;setTimeout(()=>{dragged.current=false;},450);const done=()=>d.ghost.remove();
  if(!d.drop){d.ghost.setAttribute('data-back','');const home=grid.current?.querySelector(`[data-silo-tile="${d.id}"]`)?.getBoundingClientRect();if(home){d.ghost.style.left=`${home.left}px`;d.ghost.style.top=`${home.top}px`;}setTimeout(done,reduced()?0:260);return;}
  try{localStorage.setItem(HINT_KEY,'1');}catch{/* The hint simply shows again. */}dispatchEvent(new Event('silo-home-drag-hint'));
  d.ghost.setAttribute('data-in','');setTimeout(()=>{done();onDrop(d.id,d.drop as Drop);},reduced()?0:200);};
 const press=(tile:SiloHomeTile)=>(event:React.PointerEvent<HTMLButtonElement>)=>{if(event.button||drag.current)return;const el=event.currentTarget,mouse=event.pointerType==='mouse',sx=event.clientX,sy=event.clientY;let lx=sx,ly=sy,on=false;
  const start=()=>{on=true;lift(tile.id,el,lx,ly);};
  const timer=mouse?null:setTimeout(start,320);
  const moved=(e:PointerEvent)=>{lx=e.clientX;ly=e.clientY;if(on)move(lx,ly);else if(Math.hypot(lx-sx,ly-sy)>8){if(mouse)start();else end();}};
  const up=()=>{if(on)drop();end();};
  const end=()=>{if(timer)clearTimeout(timer);removeEventListener('pointermove',moved);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);};
  addEventListener('pointermove',moved);addEventListener('pointerup',up);addEventListener('pointercancel',up);};
 // While a tile is held the page must not scroll under the finger.
 useEffect(()=>{const stop=(event:TouchEvent)=>{if(drag.current)event.preventDefault();};addEventListener('touchmove',stop,{passive:false});return()=>{removeEventListener('touchmove',stop);finish()?.ghost.remove();};},[]);
 const open=(tile:SiloHomeTile,el:HTMLElement)=>{if(dragged.current)return;
  if(reduced()){onOpen(tile.id);return;}
  const box=el.getBoundingClientRect(),grow=document.createElement('div');grow.className='silo-tile-grow';grow.style.background=tile.fill;
  const set=(l:number,t:number,w:number,h:number,r:number)=>{grow.style.left=`${l}px`;grow.style.top=`${t}px`;grow.style.width=`${w}px`;grow.style.height=`${h}px`;grow.style.borderRadius=`${r}px`;};
  set(box.left,box.top,box.width,box.height,22);document.body.appendChild(grow);void grow.offsetWidth;set(0,0,innerWidth,innerHeight,0);
  setTimeout(()=>{onOpen(tile.id);grow.style.opacity='0';setTimeout(()=>grow.remove(),260);},300);};
 const heldTile=tiles.find(tile=>tile.id===held);
 return <section className="silo-tiles-section" aria-labelledby="silo-tiles-title">
  <div className="silo-tiles-head"><h2 id="silo-tiles-title">{held?'drop it on a coin, on Send or on Receive':heading}</h2>{!held&&aside}</div>
  <p className="sr-only" role="status">{heldTile?(over==='send'?`Pay with ${heldTile.name}`:over==='receive'?`Get paid in ${heldTile.name}`:over?`Swap ${heldTile.name} into ${tiles.find(tile=>tile.id===over)?.name??''}`:`Holding ${heldTile.name}`):''}</p>
  <div className="silo-tiles" ref={grid} data-held={held??undefined}>{tiles.map((tile,index)=>{const target=Boolean(held)&&held!==tile.id&&canDropOn(held as string,tile.id);
   return <button key={tile.id} type="button" className="silo-tile" data-silo-tile={tile.id} data-source={held===tile.id||undefined} data-target={target||undefined} data-dim={Boolean(held)&&held!==tile.id&&!target||undefined} data-nudge={hint&&pairs&&index===0||undefined}
    style={{background:tile.fill,color:tile.ink,['--i' as string]:index}} onPointerDown={press(tile)} onContextMenu={event=>event.preventDefault()} onClick={event=>open(tile,event.currentTarget)}>
    <span className="silo-tile-body"><span className="silo-tile-top">{tile.icon}<strong>{tile.name}</strong></span><span className="silo-tile-big" data-long={typeof tile.big==='string'&&tile.big.length>9?(tile.big.length>12?'2':'1'):undefined}>{tile.big}</span><small>{tile.small}</small></span>
    <span className="silo-tile-into" aria-hidden="true">{tile.into??'swap into'}<b>{tile.name}</b></span>
   </button>;})}</div>
  {hint&&pairs&&!held&&<p className="silo-tiles-hint"><i aria-hidden="true"/>drag a coin onto another to swap</p>}
 </section>;
}
