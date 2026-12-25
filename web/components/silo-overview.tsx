'use client';
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element -- Native navigation and supplied local SVG artwork. */
import {SiloButtonFeel,SiloPlusMenu} from './silo-button-feel';
import {siloGrow} from '@/lib/silo/button-feel.mjs';
import {SiloAtomicPendingCard} from '@/components/silo-atomic-pending-card';
import {siloGo,siloBack,siloInApp} from '@/lib/silo/app-shell.mjs';
import {readSiloSavedZones} from './silo-backup-parts';
import {useSiloInApp,SiloInfoButton,SiloToasts,SiloGuides} from './silo-app-ui';
import {SiloLandedCard,SiloLanding,SiloLandingCard,SiloLockScreenChoice,useSiloLanding} from './silo-landing';
import {SiloLostPractice,SiloPhoneLost,useSiloPhoneLost} from './silo-phone-lost';
import {SiloShelfRow,SiloShelfScreen,siloShelfBack,siloShelfTitle,useSiloShelf} from './silo-shelf';
import {SiloAppSettings,SiloCoinPage,SiloLockNote,SiloMoreAbout,SiloOfflineCard,SiloReceiveStep,SiloWhoSees,useSiloOnline} from './silo-app-pages';
import {SILO_OFFLINE,siloBackupWord,siloClock} from '@/lib/silo/app-words.mjs';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {SiloAppHistory} from './silo-app-history';
import {SiloLine,SiloLineWay} from './silo-line';
import {siloAppHistory,siloDay} from '@/lib/silo/app-history.mjs';
import {siloWhen} from '@/lib/silo/when.mjs';
import {requestAtomicDirection} from '@/lib/silo/atomic-pending.mjs';
import {useEffect,useRef,useState,useSyncExternalStore,type KeyboardEvent,type ReactNode} from 'react';
import {useSiloBalanceVisibility,SiloReviewVisibilityNotice} from './silo-balance-visibility';
import {AlertTriangle,ArrowDownLeft,ArrowLeftRight,ArrowUpRight,BookUser,Check,ChevronLeft,ChevronRight,CircleDashed,Eye,EyeOff,History,House,LockKeyhole,Network,PauseCircle,PiggyBank,Settings2,ShieldCheck,WifiOff} from 'lucide-react';
import {SiloAssetIcon} from './silo-asset-icon';
import {useSiloKeyboardGuard} from './silo-keyboard-guard';
import {SiloThemeControl,useSiloTheme} from './silo-theme';
import {useSiloPrices,useSiloGrain,siloUsd,siloDisplayAmount} from './silo-price';
import {siloUnits} from '@/lib/silo/amounts.mjs';
import {xmrConfirmationState,xmrEtaText,xmrLockedAmount,xmrPendingIncoming,xmrNextUnlockMinutes} from '@/lib/silo/xmr-confirmations.mjs';
import {useSiloTokens,siloTokenRows,siloTokenLabel,siloTokenAmount,siloShortMint,SiloUnverified} from './silo-tokens';
import type {SiloBalanceState} from './silo-native-zone';
import type {SiloEvmReport} from './silo-evm-zone';
import type {SiloActivityPage,SiloRefreshOutcome} from './silo-solana-activity';
import {SiloActivityFeed,type SiloSolanaActivityStatus} from './silo-activity-feed';
import {BUILD_COMMIT} from '@/lib/build-commit';
import {SiloBetaBadge,type SiloBeta} from './silo-beta';
import {useSiloKeyboardFit} from './silo-keyboard-fit';
import {SiloAmountPad} from './silo-amount-pad';
import {SiloSendScreen} from './silo-send-screen';
import {SiloAddressBook} from './silo-contacts';
import {SiloAssetCard,SiloNetworkRow} from './silo-asset-card';
import {SILO_FALLBACK_LOOK,siloAssetLook,siloChainLook} from '@/lib/silo/asset-look.mjs';
import {SILO_TAGLINE} from '@/lib/silo-brand';
import {SiloUnlockHome} from './silo-unlock-home';
import {useSiloUnlockState} from './silo-unlock-state';
import {SiloOnePassphrase} from './silo-one-passphrase';
import {SiloFirstRun,siloFirstLook,type SiloFirstStep} from './silo-first-run';
import {useSiloFirstWallets} from './silo-first-wallets';
import {firstPending,setFirstPending} from '@/lib/silo/first-run.mjs';
import {SiloDeviceUnlockOffer,SiloDeviceUnlockSetting} from './silo-device-unlock';
import {siloHomeFeedState,siloHomeHeadline,siloHomeSplit,siloTileAmount} from '@/lib/silo/home-summary.mjs';
import {SILO_MOVE_HASH} from './silo-move-private-screen';
import {SiloHomeTiles,type SiloHomeTile} from './silo-home-tiles';
type Holdings={network?:'mainnet-beta'|'devnet';lamports:string|null;holdings:{mint:string;amount:string;decimals:number}[]};
export type SiloXmrHistoryRow={id:string;height:number|null;incoming:string|null;outgoing:string|null;selfTransfer?:boolean;balanceDelta:string|null;fee:string|null;confirmations:number|null;status:string;timestamp?:number|null};
type View='overview'|'wallets'|'send'|'swap'|'activity'|'settings'|'move'|'receive'|'backup'|'details'|'silos';
type Task='swap'|'cashout'|'atomic'|'usdc';
type Page='index'|'loading'|'backup'|'contacts'|'devices'|'display'|'fees'|'build'|'about'|'guides'|'lock'|'who'|'practice';
type Reason={key:string;text:string;next?:{label:string;go:()=>void}};
// Wallets are reached from Home rows, so Home is the current place while a wallet is open.
const views=[{id:'overview' as View,label:'Home',icon:House},{id:'swap' as View,label:'Swap',icon:ArrowLeftRight},{id:'activity' as View,label:'Activity',icon:History},{id:'settings' as View,label:'Settings',icon:Settings2}];
const pages:Page[]=['index','loading','backup','contacts','devices','display','fees','build','about','guides','lock','who','practice'];
const networks=['xmr','sol','zec','evm'];
const subscribeNavigation=(changed:()=>void)=>{window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);};
const navigationSnapshot=()=>/^#settings\/(xmr|sol|zec|evm)$/.test(location.hash)?'#settings/devices':/^#(overview|wallets|send|swap|activity|settings|receive)\/(xmr|sol|zec|evm|index|loading|backup|contacts|devices|display|fees|build|about|guides|lock|who|practice|cashout)$/.test(location.hash)||/^#(backup|details)\/(xmr|sol)$/.test(location.hash)||location.hash==='#swap/atomic'||(siloInApp()&&location.hash==='#swap/way')||(siloInApp()&&location.hash==='#activity/landing')||(siloInApp()&&/^#silos\/(index|new|[a-f0-9]{16}(-(in|out|edit))?)$/.test(location.hash))||location.hash==='#swap/usdc'||location.hash===SILO_MOVE_HASH?location.hash:'#overview/xmr';
const pageTitle:Record<Page,string>={index:'settings',loading:'loading',backup:'backup',contacts:'contacts',devices:'devices',display:'display',fees:'fees and privacy',build:'this build',about:'about',guides:'guides',lock:'face id and lock',who:'who sees what',practice:'practice'};
/** In the app a page is called what its row in Settings is called. */
const appPageTitle:Partial<Record<Page,string>>={backup:'if I lose this phone',contacts:'people',display:'look',fees:'fees',loading:'automatic loading'};
const pageLine:Record<Page,string>={loading:'What Silo loads by itself while your wallet is open.',index:'Backup, devices, display, fees and what this build can do.',backup:'Your encrypted wallet is kept in this browser.',contacts:'Names for addresses you pay often. Kept only in this browser.',devices:'Sign in on another device, then unlock and approve it separately.',display:'How the wallet looks and what it shows on screen.',fees:'What stays public, what costs money and what this wallet cannot promise.',build:'What works in this build and what is held.',about:'Beta, not externally audited. Use small amounts.',guides:'',lock:'How this wallet opens on this phone, and when it locks.',who:'What leaves this phone, and who can see it.',practice:''};
const subscribeSavedZones=(changed:()=>void)=>{addEventListener('silo-backup-saved-zones',changed);addEventListener('storage',changed);return()=>{removeEventListener('silo-backup-saved-zones',changed);removeEventListener('storage',changed);};};
const savedZonesSnapshot=()=>readSiloSavedZones()?.zones.slice().sort().join(',')??'';
function dayLabel(time:number|null){if(time===null)return 'Time not recorded';const day=new Date(time),today=new Date(),start=(date:Date)=>Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate());const delta=Math.round((start(today)-start(day))/86400000);return delta===0?'Today':delta===1?'Yesterday':day.toISOString().slice(0,10);}
type Activity={id:string;when:number|null;title:string;detail:string;value:string|null;state:'ok'|'held'|'danger'|'idle';word:string;network:'sol'|'xmr'};
function solanaActivity(page:SiloActivityPage|null):Activity[]{
 if(!page)return [];
 return page.rows.map(row=>{
  const title=row.status==='failed'?'Failed transaction':row.status==='receipt-unavailable'?'Receipt unavailable':row.status==='unknown'?'Unknown transaction details':row.classification==='jupiter-unverified'?'Jupiter activity · swap details unverified':row.classification==='transfer'?'Transfer observation':'Other on-chain activity';
  const net=row.nativeNetRaw,value=net!==null?`${net.startsWith('-')?'−':'+'}${siloUnits(net.replace(/^-/,''),9)} SOL`:null;
  const state=row.status==='finalized'?'ok':row.status==='failed'?'danger':'held';
  return {id:row.signature,when:row.blockTime===null?null:row.blockTime*1000,title,detail:'Solana · public · observed SOL balance change',value,state,word:row.status==='finalized'?'Confirmed':row.status==='failed'?'Failed':'Details unavailable',network:'sol' as const};
 });
}
/** Row subtitle: unchanged wording once checked, with n/10 and an approximate wait while still confirming. */
function xmrActivityDetail(confirmations:number|null,status:string){
 const state=xmrConfirmationState({confirmations});
 if(state.state==='unchecked'||status!=='pending'||state.state==='ready')return `Monero · ${confirmations??'not checked'} confirmations`;
 const eta=xmrEtaText(state.etaMinutes);
 return `Monero · ${state.confirmations}/${state.target} confirmations${eta?` · ${eta} left`:''}`;
}
function monero(rows:SiloXmrHistoryRow[]|null,decimals=12):Activity[]{
 if(!rows)return [];
 return rows.map(row=>{
  const kind=row.selfTransfer?'self':row.balanceDelta!==null?'delta':row.outgoing!==null&&row.outgoing!=='0'?'out':'in';
  const value=row.selfTransfer?`−${siloUnits(row.fee,decimals)}`:row.balanceDelta!==null?`${row.balanceDelta.startsWith('-')?'−':'+'}${siloUnits(row.balanceDelta.replace(/^-/,''),decimals)}`:kind==='out'?`−${siloUnits(row.outgoing,decimals)}`:`+${siloUnits(row.incoming,decimals)}`;
  const failed=row.status==='reported-failed'||row.status==='expired';
  const title=row.status==='reported-failed'?'Reported failed · outcome unresolved':row.status==='expired'?'Reported expired · recovery may still be held':kind==='delta'?'Account balance change':kind==='self'?'Moved within this wallet':kind==='in'?'Received':'Sent';
  return {id:row.id,when:null,title,detail:xmrActivityDetail(row.confirmations,row.status),value:`${value} XMR`,state:failed?'held':row.confirmations!==null&&row.confirmations>=10?'ok':'held',word:failed?'Not confirmed yet':row.confirmations!==null&&row.confirmations>=10?'Confirmed':'Not confirmed yet',network:'xmr' as const};
 });
}
/** When this value last changed, on this phone's clock. */
function useReadAt(value:unknown){const [seen,setSeen]=useState<{value:unknown;at:number}|null>(null);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- stamps a new reading
 useEffect(()=>{setSeen(value?{value,at:Date.now()}:null);},[value]);return seen&&seen.value===value?seen.at:null;}
export function SiloOverview({newWalletLine=null,autoReadsNote=null,autoReadsSetting=null,moveEnabled=false,atomicEnabled=false,usdcTestEnabled=false,solanaOpen=false,launchpad='',prices=false,children,xmr,zec,publicReport,evm=null,test,zecSoon=true,solanaNetwork='mainnet-beta',releaseHeld=false,evmStart='off',swapMode='held',activityPage=null,xmrHistory=null,solanaActivityStatus='off',solanaOwner=null,backupNeeded=false,conversionLive=false,onRefreshSolana,onRefreshXmr=null,onLoadOlder=null}:{newWalletLine?:ReactNode;autoReadsNote?:ReactNode;autoReadsSetting?:ReactNode;moveEnabled?:boolean;usdcTestEnabled?:boolean;evmStart?:'off'|'held'|'ready';onRefreshSolana?:()=>SiloRefreshOutcome|Promise<SiloRefreshOutcome>;onRefreshXmr?:(()=>Promise<SiloRefreshOutcome>)|null;onLoadOlder?:(()=>void)|null;solanaActivityStatus?:SiloSolanaActivityStatus;solanaOwner?:string|null;backupNeeded?:boolean;atomicEnabled?:boolean;conversionLive?:boolean;solanaOpen?:boolean;launchpad?:string;beta?:SiloBeta|null;releaseHeld?:boolean;swapMode?:'preview'|'held'|'execute';children:ReactNode;xmr:SiloBalanceState;zec:SiloBalanceState;publicReport:Holdings|null;evm?:SiloEvmReport|null;test:boolean;zecSoon?:boolean;solanaNetwork?:'mainnet-beta'|'devnet';solanaTransfersEnabled?:boolean;prices?:boolean;activityPage?:SiloActivityPage|null;xmrHistory?:SiloXmrHistoryRow[]|null}){
 useSiloKeyboardGuard();
 const inApp=useSiloInApp(),online=useSiloOnline();
 const unlockRows=useSiloUnlockState().state.rows,deckShown=unlockRows.length>0&&unlockRows.every(row=>row.status!=='open');
 const {appearance}=useSiloTheme();
 const nav=useSyncExternalStore(subscribeNavigation,navigationSnapshot,()=> '#overview/xmr');
 // The line (owner, 23 Dec 2026, idea 4): in the app the no-bridge swap is two fields and a line; #swap/way is where a swap in progress is told.
 const [view,navSlot]=nav.slice(1).split('/') as [View,string],onWay=inApp&&view==='swap'&&navSlot==='way',slot=onWay?'atomic':navSlot;
 const [wayDetails,setWayDetails]=useState(false),onLanding=inApp&&view==='activity'&&navSlot==='landing';// idea 7: Monero that arrived and is still settling
 const slotPage:Page=view==='settings'&&pages.includes(slot as Page)?slot as Page:'index',page:Page=inApp?slotPage:slotPage==='lock'?'backup':slotPage==='who'?'fees':slotPage==='practice'?'backup':slotPage;// the last three exist only in the app
 const shelfFeed=useSiloShelf(),shelfUp=siloShelfBack(slot,shelfFeed);// idea 6 light: names for parts of the Monero balance
 const selectedNetwork=networks.includes(slot)?slot:'xmr';
 const network=selectedNetwork==='zec'?'xmr':selectedNetwork;
 /* While token-swap execution is held, the memecoin swap panel is not offered at all: Swap opens straight on Convert (SOL, USDC, XMR). */
 const swapHeld=swapMode==='held',task:Task=view==='swap'&&slot==='usdc'&&usdcTestEnabled?'usdc':view==='swap'&&slot==='atomic'&&atomicEnabled?'atomic':swapHeld||(view==='swap'&&slot==='cashout')?'cashout':'swap';
 const onLine=inApp&&atomicEnabled&&!onWay&&(view==='move'||task==='atomic');
 const navigate=(next:View,zone:string=network)=>{siloGo(`#${next}/${zone}`,{moveHash:SILO_MOVE_HASH});};
 const goBack=(next:View,zone:string)=>{siloBack(`#${next}/${zone}`,{moveHash:SILO_MOVE_HASH});};
 const setTask=(next:Task)=>navigate('swap',next==='cashout'?'cashout':next==='atomic'?'atomic':next==='usdc'?'usdc':'sol');
 const setView=(next:View)=>navigate(next,next==='settings'?'index':network),setNetwork=(zone:string)=>navigate('wallets',zone);
 useSiloKeyboardFit();
 const {concealed,setConcealed,persistenceFailed}=useSiloBalanceVisibility();const [concealmentError,setConcealmentError]=useState('');
 const toggleConcealment=()=>{try{setConcealed(!concealed);setConcealmentError('');}catch(failure){setConcealmentError(failure instanceof Error?failure.message:'The display preference could not be saved.');}};
 const openNetwork=(zone:string)=>navigate('wallets',zone);
 // Back up now: open that wallet and bring its backup step into view, also when the wallet is already on screen.
 const openBackup=(zone:string)=>{if(inApp&&(zone==='sol'||zone==='xmr')){navigate('backup',zone);return;}openNetwork(zone);setTimeout(()=>{const shown=(el:Element)=>(el as HTMLElement).offsetParent!==null;(([...document.querySelectorAll('.silo-backup-gate')].find(shown))??document.getElementById(`silo-${zone}-receive`))?.scrollIntoView({behavior:'smooth',block:'start'});},80);};
 const showView=(next:View)=>{if(next==='overview')navigate('overview');else if(next==='swap'&&inApp&&atomicEnabled)navigate('swap','atomic');else setView(next);};
 const [nowMs,setNowMs]=useState(()=>Date.now());useEffect(()=>{const timer=setInterval(()=>setNowMs(Date.now()),60_000);return()=>clearInterval(timer);},[]);
 const amount=(value:string|null,decimals:number,unit:string)=>concealed?<span aria-label="Amount hidden">••••</span>:value===null?'Not checked':`${siloUnits(value,decimals)} ${unit}`;
 const synced=xmr.opened&&xmr.coverage==='checked'&&!xmr.syncError;
 const currentXmrAmount=synced?xmr.amount:null;
 const status=xmr.syncError?'Sync failed':xmr.coverage==='working'?'Syncing…':synced?'Synced':xmr.opened?'Open · syncing starts automatically':'Locked';
 // A balance read from this device's saved state is shown while the sync runs, always flagged as not final and never used as available or current.
 const savedAgo=(at:number|null|undefined)=>{if(typeof at!=='number'||!Number.isSafeInteger(at))return 'your last saved state';const minutes=Math.max(0,Math.round((nowMs-at)/60000));return minutes<1?'just now':minutes<60?`${minutes} min ago`:`${Math.round(minutes/60)} h ago`;};
 const shelfTotal=currentXmrAmount??(xmr.opened&&typeof xmr.cachedAmount==='string'?xmr.cachedAmount:null);
 const showSaved=xmr.opened&&!synced&&!xmr.syncError&&typeof xmr.cachedAmount==='string';
 const available=!synced||xmr.spendable==null?'not checked':`${siloUnits(xmr.spendable,12)} XMR`;
 // Locked funds (arriving or change in flight) are never counted as available; the wait is an estimate.
 const lockedAtomic=synced?xmrLockedAmount(xmr.amount,xmr.spendable):null;
 const lockedWait=xmrEtaText(xmrNextUnlockMinutes(xmrPendingIncoming(xmrHistory??[])));
 const lockedNote=lockedAtomic!==null&&lockedAtomic!=='0'?` · ${siloUnits(lockedAtomic,12)} XMR still confirming${lockedWait?`, spendable in ${lockedWait}`:''}`:'';
 // Display-only estimate of real funds; test networks have no value. Tokens without a price are left out and said so.
 const priceRead=useSiloPrices('1D',prices&&!test),quote=priceRead.data?.assets;
 const grain=useSiloGrain('1D',prices&&solanaNetwork==='mainnet-beta'&&Boolean(publicReport?.holdings.length)).data;
 // Token names and display-only USD values; shares the workspace's request (mints only, never the address).
 const tokens=useSiloTokens(publicReport?.network??solanaNetwork,publicReport?.holdings,prices);
 const tokenRows=publicReport?siloTokenRows(publicReport.holdings,tokens,!test&&solanaNetwork==='mainnet-beta'):[];
 const openGrain=()=>{openNetwork('sol');requestAnimationFrame(()=>document.getElementById('silo-grain')?.scrollIntoView({behavior:'smooth',block:'start'}));};
 const xmrUsd=!test&&quote?.XMR?.usd?quote.XMR.usd:null,landing=useSiloLanding(xmrHistory,inApp&&xmr.opened,xmr.coverage==='working'&&!xmr.syncError,nowMs);
 // While the settling screen is open the wallet looks again once a minute, as its refresh button would: a count that stands still would not be true.
 // eslint-disable-next-line react-hooks/exhaustive-deps -- once per minute, not once per render
 useEffect(()=>{if(onLanding&&landing.settling.length&&online&&document.visibilityState==='visible')void onRefreshXmr?.();},[nowMs]);
 const xmrValue=xmr.opened?[siloDisplayAmount(currentXmrAmount,12),quote?.XMR?.usd] as [number|null,number|null|undefined]:null;
 const solValue=publicReport&&solanaNetwork==='mainnet-beta'?[siloDisplayAmount(publicReport.lamports,9),quote?.SOL?.usd] as [number|null,number|null|undefined]:null;
 const parts=[xmrValue,solValue].filter((part):part is [number|null,number|null|undefined]=>part!==null);
 const total=parts.length&&parts.every(([value,usd])=>value!=null&&usd!=null)?parts.reduce((sum,[value,usd])=>sum+(value as number)*(usd as number),0):null;
 const privateUsd=xmrValue&&xmrValue[0]!=null&&xmrValue[1]!=null?xmrValue[0]*xmrValue[1]:null;
 const publicUsd=solValue&&solValue[0]!=null&&solValue[1]!=null?solValue[0]*solValue[1]:null;
 const solAmount=publicReport&&publicReport.lamports!==null?siloUnits(publicReport.lamports,9):null;

 // What this build can actually do. Off-in-this-build is a different state from Locked: nothing exists to unlock.
 const xmrOff=xmr.coverage==='not enabled',zecOff=!zecSoon&&zec.coverage==='not enabled';
 const xmrState=xmrOff?'Off in this build':releaseHeld?'Review held':status;
 const swapOpens=swapMode!=='held';
 // Held features are absent from navigation, not shown as dead ends.
 // The bridge-free XMR->SOL swap lives under Swap too, so the tab shows whenever it is enabled even while Jupiter swaps are held.
 const shownViews=views.filter(item=>item.id!=='swap'||swapOpens||atomicEnabled||usdcTestEnabled);
 const heldReason='Real-funds release is held. No native mainnet keys or payments can be opened until the release review is complete.';
 const goBuild=()=>navigate('settings','build');
 const icon=(state:string)=>state==='off'||state==='soon'?<CircleDashed size={16} aria-hidden="true"/>:state==='held'?<PauseCircle size={16} aria-hidden="true"/>:state==='locked'?<LockKeyhole size={16} aria-hidden="true"/>:state==='danger'?<AlertTriangle size={16} aria-hidden="true"/>:state==='ok'?<Check size={16} aria-hidden="true"/>:<span className="silo-dot"/>;
 const badge=(state:string,label:string)=><span className="silo-state" data-state={state}>{icon(state)}{label}</span>;
 // The note names the wallets the screen is about: Monero on its own page, both on Convert, Solana everywhere else.
 const solanaMainnet=solanaNetwork==='mainnet-beta';
 // One small badge in the header says which network the wallet is on; the real-funds fact lives in its label and the review step, not in a row of copy.
 const solanaReal=solanaMainnet,moneroReal=!test,networkBadgeLabel=solanaReal&&moneroReal?'Mainnet':!solanaReal&&!moneroReal?'Test network':'Mixed networks',
  networkBadgeNote=`Monero: ${moneroReal?'Mainnet · real funds':'Stagenet · test funds'}. Solana: ${solanaReal?'Mainnet · real funds':'Devnet · test funds'}.${solanaReal||moneroReal?' This uses real funds.':' This uses test funds; test balances are separate from mainnet.'}`;
 const anyOpen=(!xmrOff&&xmr.opened)||Boolean(publicReport)||solanaOpen;
 const title=view==='overview'?siloHomeHeadline({anyOpen,concealed,totalText:total!==null?siloUsd(total):null}):onWay?'on its way':view==='move'&&!onLine?'move to private':view==='receive'?'receive':view==='backup'?'back up':view==='details'?'wallet details':onLanding?(landing.settling.length?'it\u2019s here, it\u2019s settling':'settling'):view==='silos'?siloShelfTitle(slot,shelfFeed):view==='activity'?'activity':view==='swap'||view==='move'?'swap':view==='settings'?(inApp&&appPageTitle[page]||pageTitle[page]):view==='send'?'send':inApp&&view==='wallets'&&unlockRows.length===0&&!anyOpen&&!backupNeeded&&xmr.needsBackup!==true?'new wallet':({xmr:'monero',sol:'solana',evm:inApp?'other networks':'evm'} as Record<string,string>)[network]??'wallets';
 // One sentence that says what is true now, from the same state the screens below use.
 const monerosentence=xmrOff?'Monero is off in this build.':releaseHeld&&!xmr.opened?'Monero is held in this build.':xmr.syncError?'Monero sync failed. The balance is not checked.':synced?'Monero is synced.':xmr.coverage==='working'?'Monero is syncing.':xmr.opened?'Monero is open. Syncing starts automatically; the saved balance is not final until then.':'Monero is locked.';
 const solanasentence=publicReport?'Solana is connected and public.':'Solana is not checked.';
 // Home: one sentence per room, from the same reads as the rows below (display only).
 const homeSplit=siloHomeSplit({concealed,xmr:{amount:currentXmrAmount!==null?siloUnits(currentXmrAmount,12):null,usd:privateUsd!==null?siloUsd(privateUsd):null,state:monerosentence},sol:{amount:solAmount,usd:publicUsd!==null?siloUsd(publicUsd):null,state:publicReport?'Solana is not checked.':solanaOpen?'Solana is open. Its balance is not loaded yet.':'Solana is not open.'}});
 const stateLine=view==='overview'?homeSplit
  :view==='silos'||view==='activity'||view==='swap'||view==='send'||view==='move'||view==='receive'||view==='backup'||view==='details'?''
  :view==='settings'?pageLine[page]
  :network==='xmr'?`${monerosentence} Native XMR in your Monero wallet.`:network==='sol'?'Solana trades and balances are visible on-chain.':'EVM networks are public. View, receive and, where enabled, send.';

 // Why an action is unavailable, and what to do next; listed once under the row.
 const privateReasons:Reason[]=[];
 if(xmrOff)privateReasons.push({key:'off',text:'Monero is off in this build. Controls are unavailable here. Existing encrypted wallets and backups are preserved.',next:{label:'What this build can do',go:goBuild}});
 else if(releaseHeld&&!xmr.opened)privateReasons.push({key:'held',text:heldReason,next:{label:'What’s held',go:goBuild}});
 else if(!xmr.opened)privateReasons.push({key:'open',text:'Receiving and sending open once your Monero wallet is unlocked and its backup is verified.',next:{label:'Open Monero wallet',go:()=>openNetwork('xmr')}});
 else if(xmr.syncError)privateReasons.push({key:'sync',text:'Monero sync failed. Current balance is not checked; reconnect and sync again.',next:{label:'Open wallet to sync again',go:()=>openNetwork('xmr')}});
 const privateReady=!xmrOff&&xmr.opened;
 const goXmr=(anchor:'receive'|'send')=>{openNetwork('xmr');requestAnimationFrame(()=>document.getElementById(`silo-xmr-${anchor}`)?.scrollIntoView({behavior:'smooth',block:'start'}));};
 const publicReasons:Reason[]=[];
 if(swapMode==='held')publicReasons.push({key:'swap',text:'Token swaps are coming soon.',next:{label:'What’s held',go:goBuild}});
 if(swapMode==='held')publicReasons.push({key:'cashout',text:'Convert is held in this build.'});
 const action=(label:string,variant:'primary'|'secondary',enabled:boolean,go:()=>void,Icon:typeof ArrowUpRight,reasonId?:string)=><button type="button" className="silo-button" data-variant={enabled?variant:undefined} aria-disabled={enabled?undefined:true} aria-describedby={!enabled&&reasonId?reasonId:undefined} onClick={()=>{if(enabled)go();}}><Icon size={20} aria-hidden="true"/>{label}</button>;
 const builds:{name:string;zone:string;state:string;word:string;note:string}[]=[
  {name:'Solana · wallet and public reads',zone:'public',state:releaseHeld?'held':'ok',word:releaseHeld?'Review held':'Available',note:solanaNetwork==='devnet'?'Devnet · test funds':'Mainnet · real funds'},
  {name:'Swap',zone:'public',state:swapMode==='held'?'held':'ok',word:swapMode==='preview'?'Preview only':swapMode==='execute'?'Available':'Held in this build',note:swapMode==='preview'?'Unsigned preview':swapMode==='execute'?'Solana · Jupiter':'Review held'},
  ...(!xmrOff?[{name:'Monero · native XMR',zone:'private',state:releaseHeld?'held':'ok',word:releaseHeld?'Held in this build':'Available',note:releaseHeld?'Mainnet · review held':test?'Stagenet · test funds':'Mainnet'}]:[{name:'Monero · native XMR',zone:'soon',state:'off',word:'Off in this build',note:'Existing backups are preserved'}]),
  {name:'EVM · wallet and public reads',zone:'public',state:releaseHeld?'held':'ok',word:releaseHeld?'Review held':'Available',note:'Ethereum · Base · BNB'},
 ];
 const capabilities=<section className="silo-build-caps" aria-labelledby="silo-caps-title"><h2 id="silo-caps-title"><span className="silo-label">What this build can do</span></h2><ul>{builds.map(row=><li key={row.name}><span className="silo-zone-mark" data-zone={row.state==='off'?'soon':row.zone} aria-hidden="true"/><span>{row.name}</span>{badge(row.state,`${row.word} · ${row.note}`)}</li>)}</ul></section>;
 const betaNote=<p className="silo-beta-note" role="note"><span className="silo-beta">Beta</span><span><strong>Beta, not externally audited.</strong> Independent and adversarial review is required before release. Start with small amounts only after activation and keep your recovery backup.</span></p>;

 const activity=[...solanaActivity(activityPage),...monero(xmrHistory)].sort((a,b)=>(b.when??-1)-(a.when??-1));
 const feed=siloHomeFeedState({solana:solanaActivityStatus,xmr:xmrOff?'off':!xmr.opened?(unlockRows.some(row=>row.id==='xmr')?'locked':'setup'):xmr.syncError?'failed':xmrHistory===null?'syncing':'ready',count:activity.length,where:inApp?'Who sees what':undefined});
 const activityRows=(items:Activity[])=>{let last='';return items.map(item=>{const day=dayLabel(item.when),heading=day!==last;last=day;return <div key={`${item.network}:${item.id}`} className="silo-activity-item">{heading&&<p className="silo-day">{day}</p>}<div className="silo-account silo-activity-row" data-state={item.state}><SiloAssetIcon asset={item.network==='sol'?'sol':'xmr'}/><span className="silo-account-name">{item.title}<small>{item.detail}</small></span><span className="silo-account-value">{item.value===null?'—':concealed?<span aria-label="Amount hidden">••••</span>:item.value}<small className="silo-state-word" data-state={item.state}>{item.word}</small></span></div></div>;});};

 const lastChecked=xmr.lastCheckedAt!=null&&Number.isSafeInteger(xmr.lastCheckedAt)&&xmr.lastCheckedAt>=0&&xmr.lastCheckedAt<=8640000000000000?<p className="silo-last-checked">Monero last checked: {siloWhen(xmr.lastCheckedAt)}{!synced?' · historical check; current balance is not checked.':''}</p>:null;
 // Activity keeps the full, independent swap card (deadlines and the step to take); Home shows the compact one.
 // Shown whenever a swap is in progress, also while its direction is switched off in this build: then read-only, with the paused line (748-M2).
 const swapsPaused={'xmr-sol':!atomicEnabled,'sol-xmr':!moveEnabled};
 const openSwap=()=>{if(inApp&&atomicEnabled)navigate('swap','way');else setTask('atomic');};
 const pendingSwap=<SiloAtomicPendingCard paused={swapsPaused} onOpen={openSwap}/>,pendingSwapCompact=<SiloAtomicPendingCard compact paused={swapsPaused} onOpen={openSwap}/>;
 // r8 Home: which card is open (the first opened wallet, Monero before Solana, until a person chooses), and the network filter.
 const solUnverified=backupNeeded&&!solanaOpen&&!publicReport;
 const [chosenCard,setChosenCard]=useState<string|null>(null),[filter,setFilter]=useState('all');
 const defaultCard=!xmrOff&&xmr.opened?'xmr':publicReport||solanaOpen?'sol':'xmr';
 const isOpen=(id:string)=>(chosenCard??defaultCard)===id;
 const toggle=(id:string)=>setChosenCard(isOpen(id)?'':id);
 // EVM on Home before any EVM wallet exists (owner, 11 Nov 2026): a card and a chip that open the existing EVM network page, or the held wording.
 const evmPrompt=evm===null&&evmStart!=='off';
 const chips:{id:string;label:string;icon?:'xmr'|'sol'|'eth'|'base'|'bnb'|'evm';locked?:boolean}[]=[{id:'all',label:'All'},{id:'xmr',label:'Monero',icon:'xmr',locked:!xmrOff&&!xmr.opened},{id:'sol',label:'Solana',icon:'sol'},...(evm!==null?[{id:'evm',label:evm.chainName,icon:(evm.chainId===8453?'base':evm.chainId===56?'bnb':evm.chainId===1?'eth':'evm') as 'base'}]:evmPrompt?[{id:'evm',label:'EVM',icon:'evm' as const}]:[])];
 const shown=(network:string)=>filter==='all'||filter===network;
 const cards=['xmr','sol',...tokenRows.map(row=>row.mint),...(evm!==null?['evm']:[])];
 const xmrRow=shown('xmr')&&<section className="silo-ledger-row" data-zone={xmrOff?'soon':'private'} aria-labelledby="silo-row-xmr">
  <button type="button" className="silo-ledger-head" onClick={()=>openNetwork('xmr')}><SiloAssetIcon asset="xmr"/><span className="silo-ledger-name"><strong id="silo-row-xmr">Monero</strong><small>Private{!xmrOff&&!xmr.opened&&<LockKeyhole size={13} aria-label="locked"/>}</small></span>
   <span className="silo-ledger-amt">{xmrOff?'Off':!xmr.opened?'Locked':concealed?<span aria-label="Amount hidden">••••</span>:currentXmrAmount!==null?`${siloUnits(currentXmrAmount,12)} XMR`:showSaved?<span className="silo-hero-saved" aria-label="Saved balance, not final until the sync finishes">{siloUnits(xmr.cachedAmount as string,12)} XMR</span>:status}<small>{!concealed&&privateUsd!==null?`≈ ${siloUsd(privateUsd)}`:''}</small></span></button>
  <p className="silo-window-sub">{xmrOff?'Off in this build':!xmr.opened?(releaseHeld?'Held in this build':'Locked. Not opened on this device.'):`${status}${xmr.syncError?'':synced?(concealed||!lockedNote?'':` · available ${available}${lockedNote}`):showSaved&&!concealed?` · saved balance from ${savedAgo(xmr.cachedAt)}, not final until synced`:''}`}</p>
  {privateReady?<div className="silo-actions" role="group" aria-label="Private actions">
   {action('Receive','secondary',true,()=>goXmr('receive'),ArrowDownLeft)}
   {action('Send','secondary',true,()=>navigate('send','xmr'),ArrowUpRight)}
  </div>:privateReasons[0]?.key==='open'&&<div className="silo-actions" role="group" aria-label="Private actions">{action('Open Monero wallet','secondary',true,()=>openNetwork('xmr'),LockKeyhole)}</div>}
  {privateReasons.length>0&&privateReasons[0].key!=='open'&&<ul className="silo-whynot" id="silo-private-why">{privateReasons.map(reason=><li key={reason.key}>{reason.text}{reason.next&&<> <button type="button" onClick={reason.next.go}>{reason.next.label}</button></>}</li>)}</ul>}
 </section>;
 const solRow=shown('sol')&&<section className="silo-ledger-row" data-zone="public" aria-labelledby="silo-row-sol">
  <button type="button" className="silo-ledger-head" onClick={()=>openNetwork('sol')}><SiloAssetIcon asset="sol"/><span className="silo-ledger-name"><strong id="silo-row-sol">Solana</strong><small>Public</small></span>
   <span className="silo-ledger-amt">{publicReport?(concealed?<span aria-label="Amount hidden">••••</span>:solAmount!==null?`${solAmount} SOL`:'Not checked'):solanaOpen?'Open':solUnverified?'Open · verify backup':'Not connected'}<small>{!concealed&&publicUsd!==null?`≈ ${siloUsd(publicUsd)}`:''}</small></span></button>
  <p className="silo-window-sub">{publicReport?`Connected${publicReport.holdings.length?` · ${publicReport.holdings.length} token${publicReport.holdings.length===1?'':'s'}`:''}`:solanaOpen?'Open · balance not loaded yet':solUnverified?'Open. Verify your encrypted backup to receive and send.':'Not opened on this device.'}</p>
  <div className="silo-actions" role="group" aria-label="Solana actions">{publicReport||solanaOpen?<>{action('Receive','secondary',true,()=>{openNetwork('sol');requestAnimationFrame(()=>document.getElementById('silo-sol-receive')?.scrollIntoView({behavior:'smooth',block:'start'}));},ArrowDownLeft)}{action('Send','secondary',true,()=>navigate('send','sol'),ArrowUpRight)}</>:action(solUnverified?'Verify backup':'Open Solana wallet','secondary',true,()=>openNetwork('sol'),LockKeyhole)}</div>
 </section>;
 const extraCards=tokenRows.length>0||evm!==null||evmPrompt;
 // Home (owner, 10 Nov 2026, direction C): the headline and the private/public line sit in the page header (title and stateLine above);
 // then the swap in progress, one row per wallet (Monero, Solana) with balance and estimate, and one primary "Move to private".
 // Every action the r8 cards held is still here: Receive and Send per wallet, open/verify, the reasons, tokens, other networks, Sell, Activity.
 const home=<div className="silo-home">
  <div className="silo-home-main">
   {pendingSwapCompact}
   {total!==null&&<p className="silo-fine silo-home-total-note">Total counts XMR and SOL only.</p>}
   {lastChecked}
   {(cards.length>=4||evmPrompt)&&<div className="silo-asset-filter" role="group" aria-label="Show assets on">{chips.map(chip=><button key={chip.id} type="button" aria-pressed={filter===chip.id} onClick={()=>setFilter(chip.id)}>{chip.icon&&<SiloAssetIcon asset={chip.icon}/>}{chip.label}{chip.locked&&<LockKeyhole size={14} aria-label="locked"/>}</button>)}</div>}
   <section className="silo-ledger" aria-label="Your wallets">{xmrRow}{solRow}</section>
   {moveEnabled&&<div className="silo-move-cta"><button type="button" className="silo-button" data-variant="primary" onClick={()=>{requestAtomicDirection('sol-xmr');navigate('move','private');}}>Move to private</button></div>}
   {extraCards&&<section className="silo-asset-stack" aria-label="Your assets" data-deck-shown={deckShown?'true':undefined}>
    <p className="silo-asset-count">{cards.length} asset{cards.length===1?'':'s'} · {chips.length-1-(evmPrompt?1:0)} network{chips.length-(evmPrompt?1:0)===2?'':'s'}</p>
    {shown('sol')&&tokenRows.map((row,index)=>{const label=siloTokenLabel(row),isGrain=Boolean(grain&&row.mint===grain.mint),symbol=isGrain?'GRAIN':label.symbol??'Token',verified=isGrain||label.verified,id=`tok-${index}`,look=siloAssetLook(symbol,verified);
     const send=()=>{navigate('send','sol');requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('silo-send-asset',{detail:symbol==='USDC'&&verified?'usdc':{asset:'token',mint:row.mint,decimals:String(row.decimals)}})));};
     return <SiloAssetCard key={`${row.mint}:${index}`} id={id} look={look} symbol={symbol} name={isGrain?'Grainpad official token':verified?label.title:label.imitates?`Unverified · not official ${label.imitates}`:`Unverified · ${label.title}`} summary={concealed?'••••':isGrain?amount(row.amount,row.decimals,'GRAIN'):`${siloTokenAmount(row.shown)} ${label.symbol??'tokens'}`} open={isOpen(id)} onToggle={()=>toggle(id)}>
      <p className="silo-hero">{concealed?<span aria-label="Amount hidden">••••</span>:<span>{siloTokenAmount(row.shown)}</span>}<span className="silo-hero-unit">{symbol}</span></p>
      <SiloNetworkRow icon="sol" label="Public · Solana" state="Connected" on/>
      <p className="silo-window-sub"><span className="silo-token-title">{label.title}{label.verified?<Check className="silo-token-verified" size={14} aria-label="Verified token"/>:row.info?<SiloUnverified imitates={label.imitates}/>:null}</span>{' · '}<code>{siloShortMint(row.mint)}</code>{row.value!==null&&!concealed?` · ≈ ${siloUsd(row.value)}`:isGrain&&grain?.priceUsd!=null&&!concealed?` · ≈ ${siloUsd((siloDisplayAmount(row.amount,row.decimals)??0)*grain.priceUsd)}`:''}</p>
      <div className="silo-actions" role="group" aria-label={`${symbol} actions`}>{action('Receive','primary',true,()=>{openNetwork('sol');requestAnimationFrame(()=>document.getElementById('silo-sol-receive')?.scrollIntoView({behavior:'smooth',block:'start'}));},ArrowDownLeft)}{action('Send','secondary',true,send,ArrowUpRight)}{isGrain&&action('GRAIN details','secondary',true,openGrain,ChevronRight)}</div>
     </SiloAssetCard>;})}
    {evmPrompt&&shown('evm')&&<SiloAssetCard id="evm" look={{...SILO_FALLBACK_LOOK,icon:'evm'}} symbol="EVM" name="Ethereum, Base and BNB Chain" summary={evmStart==='held'?'Held in this build':'Not created'} open={isOpen('evm')} onToggle={()=>toggle('evm')}>
     <SiloNetworkRow icon="evm" label="Public · EVM" state={evmStart==='held'?'Held in this build':'Ethereum, Base and BNB Chain · view and receive; send where enabled'}/>
     <p className="silo-window-sub">{evmStart==='held'?'EVM wallets are held in this build.':'No EVM wallet on this device yet.'}</p>
     {evmStart==='ready'&&<div className="silo-actions" role="group" aria-label="EVM actions">{action('Create EVM wallet','primary',true,()=>openNetwork('evm'),ChevronRight)}</div>}
    </SiloAssetCard>}
    {evm!==null&&shown('evm')&&<SiloAssetCard id="evm" look={siloChainLook(evm.chainId)} symbol={evm.symbol??'ETH'} name={evm.chainName} summary={amount(evm.amount??null,evm.decimals??18,evm.symbol??'')} open={isOpen('evm')} onToggle={()=>toggle('evm')}>
     <p className="silo-hero">{amount(evm.amount??null,evm.decimals??18,'')}<span className="silo-hero-unit">{evm.symbol}</span></p>
     <SiloNetworkRow icon={evm.chainId===8453?'base':evm.chainId===56?'bnb':evm.chainId===1?'eth':'evm'} label="Public · EVM" state={`${evm.chainName} · view and receive; send where enabled`}/>
     <p className="silo-window-sub">{`${evm.tokens} listed token${evm.tokens===1?'':'s'}`}</p>
     <div className="silo-actions" role="group" aria-label={`${evm.chainName} actions`}>{action('Open wallet','primary',true,()=>openNetwork('evm'),ChevronRight)}</div>
    </SiloAssetCard>}
   </section>}
   {/* Swap and Cash out appear only when this build can do them; held features are simply absent (owner, 23 October 2026). */}
   {swapOpens&&<section className="silo-section silo-sell" aria-labelledby="silo-sell-title">
    <div className="silo-section-head"><h2 id="silo-sell-title"><span className="silo-label">Sell any Solana token to XMR</span></h2></div>
    <p className="silo-fine">{swapMode==='execute'?'Pick the token you hold. Anything other than SOL or USDC is swapped to SOL first, then the SOL is converted to XMR.':'Convert SOL or USDC to XMR here. Swapping other tokens first is not live in this build.'}</p>
    <div className="silo-actions" role="group" aria-label="Sell for XMR">
     {action('Sell for XMR','primary',true,()=>navigate('swap','cashout'),ArrowLeftRight)}
     {action('Swap tokens','secondary',true,()=>navigate('swap','sol'),ArrowLeftRight)}
    </div>
    {swapMode==='preview'&&<p className="silo-fine">Swaps are an unsigned preview in this build. Convert opens its review; orders and deposits show their own holds.</p>}
   </section>}
   {activity.length>0&&<section className="silo-section" aria-labelledby="silo-recent-title">
    <div className="silo-section-head"><h2 id="silo-recent-title"><span className="silo-label">Recent activity</span></h2><button type="button" className="silo-button" data-variant="quiet" onClick={()=>showView('activity')}>See all</button></div>
    <div className="silo-account-list">{activityRows(activity.slice(0,3))}</div>
   </section>}
  </div>
 </div>;


 // iPhone app (owner, 19 Dec 2026): Home leads with the wallets and three big actions, the backup reminder sits under the
 // wallets instead of above the page, and a first open with no wallet shows two clear doors. The web Home is unchanged.
 const [settled,setSettled]=useState(false);useEffect(()=>{const timer=setTimeout(()=>setSettled(true),700);return()=>clearTimeout(timer);},[]);
 const noWallet=unlockRows.length===0&&!anyOpen&&!backupNeeded&&xmr.needsBackup!==true;
 // One path for a new person (idea 3): both wallets, one passphrase, one file. Where the wallets cannot take part, the old doors stay.
 const firstWallets=useSiloFirstWallets(),[firstStep,setFirstStep]=useState<SiloFirstStep|null>(null),[firstBack,setFirstBack]=useState(false),canFirst=inApp&&firstWallets.zones.includes('solana'),onFirst=inApp&&view==='overview'&&firstStep!==null;
 const openRestore=()=>{openNetwork('sol');setTimeout(()=>{const box=[...document.querySelectorAll('details.silo-restore-options')].find(el=>(el as HTMLElement).offsetParent!==null&&/Restore encrypted backup/.test(el.querySelector('summary')?.textContent??''));if(box instanceof HTMLDetailsElement){box.open=true;box.scrollIntoView({block:'start'});}},120);};
 const welcome=<section className="silo-welcome" aria-labelledby="silo-welcome-title">
  <span className="silo-welcome-logo"><img src={inApp?'/brand/silo-logo-on-orange.svg':'/brand/silo-logo.svg'} alt="Silo" width={92} height={32}/></span>
  <h1 id="silo-welcome-title">ape in public<span className="silo-stop" aria-hidden="true">.</span><br/>cash out private<span className="silo-stop" aria-hidden="true">.</span></h1>
  <p>One wallet for Solana and Monero. Only you hold the keys.</p>
  <div className="silo-welcome-actions"><button type="button" className="silo-button" data-variant="primary" onClick={()=>canFirst?(setFirstBack(false),setFirstStep('pass')):openNetwork('sol')}>Make my silo</button><button type="button" className="silo-button" onClick={()=>canFirst?setFirstStep('restore'):openRestore()}>I already have one</button>
   {test&&<p className="silo-welcome-test"><i aria-hidden="true"/>Test network · no real money</p>}</div>
 </section>;
 // Stopped before the file was proven (idea 3): after the unlock the same path goes on from the file, once; Home is one tap away. A backup proven elsewhere ends it.
 const firstAsked=useRef(false),firstHold=firstWallets.setHold;
 const solanaLocked=unlockRows.some(row=>row.id==='solana'&&row.status!=='open');
 useEffect(()=>{if(!inApp||firstStep!==null)return;if(deckShown||noWallet){firstAsked.current=false;return;}if(!firstPending(localStorage))return;
  if(!backupNeeded){if(solanaLocked)return;const over=setTimeout(()=>{setFirstPending(localStorage,false);firstHold(false);},1500);return()=>clearTimeout(over);}
  if(view!=='overview'||!canFirst||firstAsked.current)return;const timer=setTimeout(()=>{firstAsked.current=true;setFirstBack(true);setFirstStep('save');},600);return()=>clearTimeout(timer);
 },[inApp,view,firstStep,deckShown,noWallet,solanaLocked,backupNeeded,canFirst,firstHold]);
 const appAmount=(text:string|null)=>concealed&&text?<span aria-label="Amount hidden">••••</span>:text;
 const xmrRowAmount=xmrOff?'Off':!xmr.opened?(unlockRows.some(row=>row.id==='xmr')?'Locked':'Set up'):currentXmrAmount!==null?appAmount(`${siloUnits(currentXmrAmount,12)} XMR`):showSaved||inApp&&!online&&typeof xmr.cachedAmount==='string'?appAmount(`${siloUnits(xmr.cachedAmount as string,12)} XMR`):xmr.syncError?'Not checked':'Syncing…';
 const solRowAmount=publicReport?appAmount(solAmount!==null?`${solAmount} SOL`:'Not checked'):solanaOpen?'Open':solUnverified?'Back up first':unlockRows.some(row=>row.id==='solana')?'Locked':'Set up';
 const savedZones=useSyncExternalStore(subscribeSavedZones,savedZonesSnapshot,()=>'');
 // A backup file was saved before, and a wallet made since is not in it (owner, 19 Dec 2026): ask for one new file with everything.
 const walletZones=[...new Set([...unlockRows.map(row=>row.id),...(xmr.opened?['xmr']:[]),...(publicReport||solanaOpen?['solana']:[])])];
 const savedList=savedZones?savedZones.split(','):null,missing=savedList?walletZones.filter(zone=>!savedList.includes(zone)):[];
 const zoneName:Record<string,string>={solana:'Solana',xmr:'Monero',evm:'Ethereum, Base and BNB',btc:'Bitcoin'};
 const backupDue=backupNeeded||xmr.needsBackup===true,onlyMoneroDue=xmr.needsBackup===true&&!backupNeeded&&Boolean(publicReport||solanaOpen);
 const refresh=!backupDue&&missing.length>0&&<button type="button" className="silo-nudge" onClick={()=>openBackup(missing.includes('xmr')?'xmr':'sol')}><ShieldCheck size={22} aria-hidden="true"/><span><strong>Save a new backup</strong><small>Your last backup does not have {missing.map(zone=>zoneName[zone]??zone).join(' or ')} yet.</small></span><span className="silo-nudge-go">Back up</span></button>;
 const nudge=refresh||backupDue&&<button type="button" className="silo-nudge" onClick={()=>backupNeeded&&canFirst&&walletZones.every(zone=>zone==='solana'||zone==='xmr'&&xmr.opened)?(setFirstBack(true),setFirstStep('save')):openBackup(xmr.needsBackup===true?'xmr':'sol')}><ShieldCheck size={22} aria-hidden="true"/><span><strong>{onlyMoneroDue?'Back up Monero too':'Back up your wallet'}</strong><small>{onlyMoneroDue?'Your saved backup does not have Monero yet.':'Takes a minute. It is the only way back if you lose this phone.'}</small></span><span className="silo-nudge-go">Back up</span></button>;
 const receiveReady={sol:Boolean(publicReport)&&!solUnverified,xmr:privateReady};
 // App Home (owner, 21 Dec 2026, prototype M14): one home and no tab bar. Top to bottom: what you have, what needs you, your
 // money as tiles in each asset's own colour, what happened, and a dock with Receive, Swap and Send. Display only: the tiles and
 // the dock open the screens that already exist. Tokens Silo has not verified stay inside the Solana wallet, on its own page.
 const swapShown=shownViews.some(item=>item.id==='swap');
 const tokenTiles=tokenRows.map(row=>{const label=siloTokenLabel(row),isGrain=Boolean(grain&&row.mint===grain.mint),symbol=isGrain?'GRAIN':label.symbol??'Token';return {row,symbol,verified:isGrain||label.verified};}).filter(item=>item.verified&&(item.row.shown??0)>0);
 const otherTokens=tokenRows.length-tokenTiles.length;
 const tokenUsd=tokenTiles.reduce((sum,item)=>sum+(item.row.value??0),0);
 const appTotal=total!==null?total+tokenUsd:null,appPublic=publicUsd!==null?publicUsd+tokenUsd:null;
 // Offline (owner, 23 Dec 2026): the last amount stays on screen with the time it was read. Kept in memory only, never stored.
 const solRead=useReadAt(publicReport),xmrRead=currentXmrAmount!==null?xmr.lastCheckedAt??null:null;
 const readAt=appTotal===null?null:Math.min(...[solValue?solRead:null,xmrValue?xmrRead:null].filter((at):at is number=>typeof at==='number'));
 const [last,setLast]=useState<{total:number;at:number}|null>(null);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- remembers the last full reading while there is a connection
 useEffect(()=>{if(online&&navigator.onLine&&appTotal!==null&&readAt!==null&&Number.isFinite(readAt))setLast(was=>was?.total===appTotal&&was.at===readAt?was:{total:appTotal,at:readAt});},[online,appTotal,readAt]);
 const offline=inApp&&!online,shownTotal=offline?last?.total??null:appTotal;
 const privateShare=privateUsd!==null&&appPublic!==null&&privateUsd+appPublic>0?Math.round(privateUsd/(privateUsd+appPublic)*100):null;
 const tileIcon=(asset:'sol'|'xmr'|'usdc'|'grain'|'token'|'eth'|'base'|'bnb'|'evm')=><span className="silo-tile-icon"><SiloAssetIcon asset={asset}/></span>;
 const hiddenBar=<span className="silo-tile-hidden" aria-label="Amount hidden"/>;
 // A tile is narrow: its amount is cut to fit with its unit (never rounded up). The coin's own screen shows it exactly.
 const tileBig=(value:ReactNode)=>typeof value==='string'?siloTileAmount(value):value;
 const solLook=siloAssetLook('sol'),xmrLook=siloAssetLook('xmr');
 const homeTiles:SiloHomeTile[]=[
  {id:'sol',name:'Solana',fill:solLook.fill,ink:solLook.ink,icon:tileIcon('sol'),big:publicReport&&publicUsd!==null?(concealed?hiddenBar:siloUsd(publicUsd)):tileBig(solRowAmount),small:publicReport&&publicUsd!==null&&solAmount!==null&&!concealed?`${solAmount} SOL · public`:'Public'},
  ...(!xmrOff?[{id:'xmr',name:'Monero',fill:xmrLook.fill,ink:xmrLook.ink,icon:tileIcon('xmr'),big:privateUsd!==null?(concealed?hiddenBar:siloUsd(privateUsd)):tileBig(xmrRowAmount),small:privateUsd!==null&&currentXmrAmount!==null&&!concealed?`${siloUnits(currentXmrAmount,12)} XMR · private`:showSaved||offline&&typeof xmr.cachedAmount==='string'?'Saved balance, not final':'Private'}]:[]),
  ...tokenTiles.map(({row,symbol})=>{const look=siloAssetLook(symbol,true),asset=symbol==='USDC'?'usdc' as const:symbol==='GRAIN'?'grain' as const:'token' as const;return {id:`tok:${row.mint}`,name:symbol,fill:look.fill,ink:look.ink,icon:tileIcon(asset),big:concealed?hiddenBar:row.value!==null?siloUsd(row.value):tileBig(`${siloTokenAmount(row.shown)} ${symbol}`),small:row.value!==null&&!concealed?`${siloTokenAmount(row.shown)} ${symbol} · public`:'Public · on Solana'};}),
  ...(evm!==null?[(look=>({id:'evm',name:evm.chainName,fill:look.fill,ink:look.ink,icon:tileIcon(evm.chainId===8453?'base':evm.chainId===56?'bnb':evm.chainId===1?'eth':'evm'),big:concealed?hiddenBar:evm.amount!==null?tileBig(`${siloUnits(evm.amount,evm.decimals)} ${evm.symbol}`):'Not checked',small:'Public'}))(siloChainLook(evm.chainId))]:[]),
 ];
 const tileZone=(id:string)=>id==='xmr'?'xmr':id==='evm'?'evm':'sol';
 // What a drop of one coin on another opens: only a swap screen this build really has for that pair.
 const dropRoute=(from:string,to:string):(()=>void)|null=>{
  if(from==='sol'&&to==='xmr')return moveEnabled?()=>{requestAtomicDirection('sol-xmr');navigate('move','private');}:swapShown?()=>showView('swap'):null;
  if(from==='xmr'&&to==='sol')return atomicEnabled?()=>setTask('atomic'):swapShown?()=>showView('swap'):null;
  const usdc=(id:string)=>id.startsWith('tok:')&&tokenTiles.some(item=>`tok:${item.row.mint}`===id&&item.symbol==='USDC');
  if(usdcTestEnabled&&((usdc(from)&&to==='xmr')||(from==='xmr'&&usdc(to))))return()=>setTask('usdc');
  if(swapOpens&&tileZone(from)==='sol'&&tileZone(to)==='sol')return()=>setTask('swap');
  return null;};
 // Receive is its own screen in the app (owner, 22 Dec 2026): the wallet's own address section, shown alone as a poster. A wallet
 // that cannot show an address yet says there what is missing and has the one button that fixes it (owner, 23 Dec 2026).
 const canReceive={sol:solanaOpen||receiveReady.sol,xmr:privateReady&&xmr.needsBackup!==true};
 const receiveFor=(zone:string)=>{if(zone==='evm')openNetwork('evm');else navigate('receive',zone==='xmr'?'xmr':'sol');};
 const receiveState=network==='xmr'?(xmr.needsBackup===true?'backup':xmr.opened?'opening':unlockRows.some(row=>row.id==='xmr')?'locked':'none'):solUnverified?'backup':canReceive.sol?'opening':unlockRows.some(row=>row.id==='solana')?'locked':'none';
 const tileFill=(zone:string)=>homeTiles.find(tile=>tileZone(tile.id)===zone)?.fill??'#14110e';
 const receiveDefault=canReceive.sol||!canReceive.xmr?'sol':'xmr';
 const sendDefault=solanaOpen||!xmr.opened?'sol':'xmr';
 const appHome=<div className="silo-home silo-app-home silo-m-home">
  <section className="silo-m-hero" aria-label="What you have">
   <div className="silo-m-top"><span className="silo-m-logo"><img src="/brand/silo-logo-on-orange.svg" alt="Silo" width={92} height={32}/></span>
    <span className="silo-m-tools">{(xmr.opened||solanaOpen)&&<button type="button" onClick={()=>location.reload()} aria-label="Lock wallets"><LockKeyhole size={16} aria-hidden="true"/>Lock</button>}<button type="button" onClick={()=>showView('settings')}><Settings2 size={16} aria-hidden="true"/>Settings</button></span></div>
   <p className="silo-m-label">{offline&&last?`you had, at ${siloClock(last.at)}`:shownTotal!==null?'you have about':'you have'}<button type="button" onClick={toggleConcealment} aria-pressed={concealed}>{concealed?'show':'hide'}</button><span className="silo-m-net" data-mode={networkBadgeLabel==='Test network'?'test':'mainnet'} role="note" aria-label={networkBadgeNote}><i aria-hidden="true"/>{networkBadgeLabel}</span></p>
   <p className="silo-m-total">{concealed?<span className="silo-m-hidden" aria-label="Amount hidden"/>:shownTotal!==null?siloUsd(shownTotal):test?'test money':'not priced'}</p>
   {offline&&<p className="silo-m-offline" role="status"><WifiOff size={16} aria-hidden="true"/>{SILO_OFFLINE.tag}</p>}
   {offline?null:privateShare!==null?<div className="silo-m-split" role="img" aria-label={`${privateShare}% private, ${100-privateShare}% public`}><span className="silo-m-bar"><i data-side="private" style={{flexGrow:Math.max(privateShare,3)}}/><i data-side="public" style={{flexGrow:Math.max(100-privateShare,3)}}/></span><span className="silo-m-barl"><span>{privateShare}% private</span><span>{100-privateShare}% public</span></span></div>
    :<p className="silo-m-line">{test?'Test network. No real money, so no dollar value.':homeSplit}</p>}
  </section>
  <div className="silo-m-need">{landing.landed&&<SiloLandedCard landed={landing.landed} usd={xmrUsd} concealed={concealed} offline={offline} onSend={()=>navigate('send','xmr')} onSeen={landing.seen}/>}<SiloLandingCard items={landing.settling} concealed={concealed} onOpen={el=>siloGrow(el,'#ff6600',()=>navigate('activity','landing'))}/>{pendingSwapCompact}{autoReadsNote}{nudge}<SiloDeviceUnlockOffer/></div>
  <SiloHomeTiles tiles={homeTiles} heading="your money" canDropOn={(from,to)=>dropRoute(from,to)!==null} onOpen={id=>openNetwork(tileZone(id))}
   onDrop={(from,drop)=>{if(offline&&drop.kind!=='receive')return;if(drop.kind==='tile')dropRoute(from,drop.id)?.();else if(drop.kind==='send')navigate('send',tileZone(from)==='xmr'?'xmr':'sol');else receiveFor(tileZone(from));}}
   sendId="silo-dock-send" receiveId="silo-dock-receive" aside={<span className="silo-m-pills"><SiloPlusMenu label="Add" choices={[{id:'contact',label:'A contact',icon:<BookUser size={18}/>,onPick:()=>navigate('settings','contacts')},...(shelfFeed?[{id:'silo',label:'A silo',icon:<PiggyBank size={18}/>,onPick:()=>navigate('silos','new')}]:[]),{id:'network',label:'Another network',icon:<Network size={18}/>,onPick:()=>openNetwork('evm')},{id:'backup',label:'A backup',icon:<ShieldCheck size={18}/>,onPick:()=>navigate('settings','backup')}]}/></span>}/>
  {otherTokens>0&&<button type="button" className="silo-m-more" onClick={()=>openNetwork('sol')}><span><strong>{otherTokens} more {otherTokens===1?'token':'tokens'} in Solana</strong><small>Not verified by Silo, so they stay on the Solana page.</small></span><ChevronRight size={18} aria-hidden="true"/></button>}
  {offline&&<SiloOfflineCard/>}
  {/* Always on the home, also when nothing happened yet (owner, 22 Dec 2026): the way into Activity must be visible and say what it is. */}
  {!(offline&&activity.length===0)&&<section className="silo-section silo-m-feed" aria-labelledby="silo-recent-title">
   <div className="silo-tiles-head"><h2 id="silo-recent-title">{landing.landed?'while you were away':'what happened'}</h2><button type="button" className="silo-m-pill" onClick={()=>showView('activity')}><History size={16} aria-hidden="true"/>See all</button></div>
   {/* The list never claims "nothing" while a source is off, locked, loading or failed: it says which, in words. */}
   {activity.length>0?<><SiloAppHistory rows={siloAppHistory({page:activityPage,monero:xmrHistory,test}).slice(0,4)} concealed={concealed}/>{!offline&&feed.notes.map(note=><p key={note} className="silo-m-feed-note" role="status">{feed.busy&&<i className="silo-m-spin" aria-hidden="true"/>}{note}</p>)}</>
    :<button type="button" className="silo-m-empty" data-busy={feed.busy||undefined} onClick={()=>showView('activity')}><i aria-hidden="true">{feed.busy?<b className="silo-m-spin"/>:<History size={20}/>}</i><span role="status"><strong>{feed.title}</strong>{feed.notes.map(note=><small key={note}>{note}</small>)}<small>Tap to open Activity.</small></span><ChevronRight size={18} aria-hidden="true"/></button>}
  </section>}
  <nav className="silo-m-dock" aria-label="Wallet actions" data-swap={swapShown||undefined}>
   <button type="button" id="silo-dock-receive" onClick={event=>siloGrow(event.currentTarget,tileFill(receiveDefault),()=>receiveFor(receiveDefault))}><i aria-hidden="true"><ArrowDownLeft size={18}/></i><span>Receive</span></button>
   {swapShown&&<button type="button" className="silo-m-dot" disabled={offline} {...siloWhy([offline,SILO_OFFLINE.why])} onClick={event=>siloGrow(event.currentTarget,'#ff6600',()=>showView('swap'))}><ArrowLeftRight size={24} aria-hidden="true"/><small>Swap</small></button>}
   <button type="button" id="silo-dock-send" disabled={offline} {...siloWhy([offline,SILO_OFFLINE.why])} onClick={event=>siloGrow(event.currentTarget,tileFill(sendDefault),()=>navigate('send',sendDefault))}><span>Send</span><i aria-hidden="true"><ArrowUpRight size={18}/></i></button>
  </nav>
 </div>;
 // Coin page (owner, 22 Dec 2026, prototype M14): the tile, opened. What you have in this coin, who can see it, and the three
 // things you do with it. The wallet's own controls follow underneath, unchanged.
 // In the app a wallet is three short screens instead of one long page: the coin itself, its backup tools and its details.
 // The two extra screens are the same wallet section with everything else hidden (app/app/silo-app.css); nothing in the wallet's
 // own code, its checks or its handlers changes. A wallet that is not open shows its unlock step whatever the route says.
 const coinOpen=inApp&&((network==='sol'&&(solanaOpen||Boolean(publicReport)))||(network==='xmr'&&!xmrOff&&xmr.opened));
 const coinPart=coinOpen&&(view==='backup'||view==='details')?view:null,coinName=network==='xmr'?'Monero':'Solana';
 const dayWord=(at:number)=>siloDay(at,nowMs).replace(/^(Today|Yesterday)$/,word=>word.toLowerCase());
 const saved=readSiloSavedZones(),backupWord=(zone:'sol'|'xmr')=>siloBackupWord({needsBackup:zone==='xmr'?xmr.needsBackup===true:backupNeeded,savedAt:saved?.at||null,inFile:saved?saved.zones.includes(zone==='xmr'?'xmr':'solana'):null},(day:number)=>dayWord(day));
 const coinHead=coinOpen&&view==='wallets'&&(()=>{const isX=network==='xmr',look=isX?xmrLook:solLook,usd=isX?privateUsd:publicUsd,exact=isX?(currentXmrAmount!==null?`${siloUnits(currentXmrAmount,12)} XMR`:null):(publicReport&&solAmount!==null?`${solAmount} SOL`:null);
  const swap=isX?dropRoute('xmr','sol'):dropRoute('sol','xmr'),funds=isX?(test?'Stagenet · test funds':null):solanaNetwork==='devnet'?'Devnet · test funds':null;
  return <SiloCoinPage coin={isX?'xmr':'sol'} look={look} amount={exact??(isX?xmrRowAmount:solRowAmount)} usd={usd!==null&&exact?siloUsd(usd):null} funds={funds} concealed={concealed&&exact!==null}
   offline={offline} onReceive={()=>receiveFor(network)} onSend={()=>navigate('send',network)} onSwap={swap} silos={isX&&shelfFeed?<SiloShelfRow feed={shelfFeed} total={shelfTotal} fresh={currentXmrAmount!==null} concealed={concealed} onOpen={()=>navigate('silos','index')}/>:null} rows={siloAppHistory({page:isX?null:activityPage,monero:isX?xmrHistory:null,test}).slice(0,3)}
   feed={siloHomeFeedState({solana:isX?'ready':solanaActivityStatus,xmr:!isX?'off':xmr.syncError?'failed':xmrHistory===null?'syncing':'ready',count:0,where:'Who sees what'})} onAll={()=>showView('activity')}
   backup={backupWord(isX?'xmr':'sol')} onBackup={()=>navigate('backup',network)} onDetails={()=>navigate('details',network)}/>;})();
 // "If I lose this phone" (idea 8): what was seen of the file and when, and the practice that sees it again.
 const lost=useSiloPhoneLost({wallets:walletZones,due:backupDue,day:dayWord,silosAt:shelfFeed?.shelf.changedAt??0}),[practiseFrom,setPractiseFrom]=useState<'find'|'save'>('find'),onPractice=inApp&&view==='settings'&&page==='practice';
 const practise=(from:'find'|'save')=>{setPractiseFrom(from);navigate('settings','practice');};
 const appSettings=<SiloAppSettings go={id=>navigate('settings',id)} backup={lost.row}/>;
 const group=(name:string,rows:{id:Page;title:string;sub:string}[])=><section className="silo-group" aria-labelledby={`silo-group-${name.replace(/\W+/g,'-')}`}><div className="silo-section-head"><h2 id={`silo-group-${name.replace(/\W+/g,'-')}`}><span className="silo-label">{name}</span></h2></div>{rows.map(row=><button key={row.id} type="button" className="silo-link-row" onClick={()=>navigate('settings',row.id)}><span>{row.title}<small>{row.sub}</small></span><ChevronRight size={18} aria-hidden="true"/></button>)}</section>;
 const settingsIndex=<div className="silo-settings-groups">
  {group('Wallet',[{id:'backup',title:'Back up and recover',sub:'Your encrypted wallet is kept in this browser.'},{id:'contacts',title:'Contacts',sub:'Names for addresses you pay often. Kept only in this browser.'},{id:'devices',title:'Account and devices',sub:'Sign in, unlock a synced vault and approve another device.'},...(autoReadsSetting?[{id:'loading' as Page,title:'Automatic loading',sub:'Your Solana balance and activity. On or off.'}]:[])])}
  <section className="silo-group" aria-label="Other networks"><button type="button" className="silo-link-row" onClick={()=>openNetwork('evm')}><span>Other networks<small>Ethereum, Base, BNB Chain and Robinhood Chain: view and receive; send where enabled.</small></span><ChevronRight size={18} aria-hidden="true"/></button></section>
   {group('Display',[{id:'display',title:'Appearance and hidden amounts',sub:'Dark, light or your device setting. Hide balances on every screen.'}])}
  {group('About Silo',[{id:'fees',title:'Fees, privacy and limits',sub:'What is public, what costs money and what is not promised.'},{id:'build',title:'What this build can do',sub:'Available, preview only and held.'},{id:'about',title:'About',sub:'Beta, not externally audited. Build and links.'}])}
 </div>;
 const aboutPage=<div className="silo-about">
  {betaNote}
  <dl>
   <div><dt>Slogan</dt><dd>{SILO_TAGLINE}</dd></div>
   <div><dt>Custody</dt><dd>Keys are created and encrypted on this device. Silo cannot reset a password or recover a wallet for you.</dd></div>
   <div><dt>Build</dt><dd><code>{BUILD_COMMIT??'not recorded (local build)'}</code></dd></div>
  </dl>
  <a className="silo-textlink" href={`${launchpad}/`}>Built at Grainpad<ArrowUpRight size={14} aria-hidden="true"/></a>
  <a className="silo-textlink" href={`${launchpad}/scan`}>Field Scan<ArrowUpRight size={14} aria-hidden="true"/></a>
 </div>;
 const taskNote:Partial<Record<Task,string>>={atomic:'XMR to SOL · You claim on chain; if it stalls, funds come back.',usdc:'USDC and XMR, both directions · Test assets only, no real money.'};
 // The no-bridge swap is a third task; while token swaps are held the selector offers only Convert and No bridge.
 const taskIds:Task[]=[...(swapHeld?[]:['swap' as Task]),'cashout' as Task,...(atomicEnabled?['atomic' as Task]:[]),...(usdcTestEnabled?['usdc' as Task]:[])];
 const taskKeys=(event:KeyboardEvent<HTMLButtonElement>)=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const order=taskIds;const next:Task=order[(order.indexOf(task)+(event.key==='ArrowLeft'||event.key==='ArrowUp'?order.length-1:1))%order.length];setTask(next);requestAnimationFrame(()=>document.getElementById(`silo-task-${next}`)?.focus());};
 const taskSelector=<div className="silo-task"><div className="silo-selector" role="radiogroup" aria-label="What do you want to do">{taskIds.map(id=><button key={id} id={`silo-task-${id}`} type="button" role="radio" aria-checked={task===id} tabIndex={task===id?0:-1} onKeyDown={taskKeys} onClick={()=>setTask(id)}><ArrowLeftRight size={20} aria-hidden="true"/>{id==='swap'?'Swap tokens':id==='cashout'?'Convert':id==='usdc'?<>USDC / XMR{' '}<span className="silo-test-badge">Test</span></>:<>No bridge{' '}<SiloBetaBadge/></>}</button>)}</div>{taskNote[task]&&<p className="silo-fine">{taskNote[task]}</p>}</div>;
 const subpage=view==='settings'&&page!=='index';
 return <div className="silo-app exposure-shell" data-view={view==='receive'||view==='backup'||view==='details'?'wallets':view} data-coin-part={coinPart??undefined} data-receive={view==='receive'||undefined} data-network={network} data-theme={appearance} data-task={task} data-land={onLanding||undefined} data-line={onLine?'line':onWay?(wayDetails?'details':'way'):undefined} data-page={view==='settings'?page:undefined} data-offline={offline||undefined} data-consent={solanaActivityStatus==='consent'||undefined} data-send-open={view==='send'&&(network==='xmr'?xmr.opened:solanaOpen)?'true':undefined} data-first={onFirst?siloFirstLook(firstStep):onPractice?'practice':undefined} data-welcome={inApp&&view==='overview'&&noWallet&&!onFirst?(settled?'shown':'waiting'):undefined} data-locked={inApp&&view==='overview'&&deckShown&&!onFirst?'true':undefined} data-coin-open={coinHead?'true':undefined} data-app-home={inApp&&view==='overview'&&!deckShown&&!noWallet&&!onFirst?'true':undefined}><SiloAmountPad/>
  <aside className="silo-sidebar"><a href="/" className="silo-wordmark"><img className="silo-logo-full" src={appearance==='light'?'/brand/silo-connected-logo.svg':'/brand/silo-connected-logo-dark.svg'} alt="Silo" width={104} height={36}/><img className="silo-logo-compact" src={appearance==='light'?'/brand/silo-symbol.svg':'/brand/silo-symbol-dark.svg'} alt="Silo" width={30} height={32}/></a><p className="silo-sidebar-line">{SILO_TAGLINE}</p>
   <nav aria-label="Wallet navigation">{shownViews.map(({id,label,icon:Icon})=><button key={id} onClick={()=>showView(id)} aria-current={view===id||(id==='overview'&&view==='wallets')?'page':undefined}><Icon size={20} aria-hidden="true"/><span>{label}</span></button>)}</nav>
  </aside>
  <main id="main-content" className="silo-main">
   {!inApp&&(backupNeeded||xmr.needsBackup===true)&&<div className="silo-backup-banner" role="status"><div><strong>Back up your wallet to protect your funds.</strong><span>Until you export an encrypted backup and verify it, this wallet exists only in this browser.</span></div><button type="button" onClick={()=>openBackup(xmr.needsBackup===true?'xmr':'sol')}>Back up now</button></div>}
   <header className="silo-page-header"><div className="silo-title"><div className="silo-brand-row"><span className="silo-mobile-logo"><img src={inApp&&view==='overview'&&deckShown?'/brand/silo-logo-on-orange.svg':'/brand/silo-logo.svg'} alt="Silo" width={70} height={24}/></span><span className="silo-net-badge" data-mode={networkBadgeLabel==='Test network'?'test':'mainnet'} data-solana={solanaNetwork} role="note" title={networkBadgeNote} aria-label={networkBadgeNote}><i aria-hidden="true"/>{networkBadgeLabel}</span></div><div className="silo-title-text">{subpage&&<button type="button" className="silo-back" onClick={()=>goBack('settings','index')}><ChevronLeft size={18} aria-hidden="true"/>Settings</button>}{(view==='wallets'||view==='send'||view==='move'||view==='receive'||view==='backup'||view==='details'||(inApp&&(view==='silos'||view==='swap'||view==='activity'||(view==='settings'&&!subpage))))&&<button type="button" className="silo-back" onClick={()=>view==='silos'?shelfUp.to?goBack('silos',shelfUp.to):goBack('wallets','xmr'):coinPart?goBack('wallets',network):onWay?goBack('swap','atomic'):goBack('overview',network)}><ChevronLeft size={18} aria-hidden="true"/>{view==='silos'?shelfUp.label:coinPart?coinName:onWay?'Swap':view==='receive'?'Back':'Home'}</button>}<h1>{title}<span className="silo-stop" aria-hidden="true">.</span>{inApp&&stateLine&&view!=='overview'&&<SiloInfoButton title={title.charAt(0).toUpperCase()+title.slice(1)} guide={view==='wallets'?(network==='xmr'?'privacy':network==='sol'?'privacy':undefined):view==='settings'&&page==='backup'?'backup':undefined}><p>{stateLine}</p></SiloInfoButton>}</h1>{stateLine&&!inApp&&<p className="silo-state-line">{stateLine}</p>}</div></div><div className="silo-header-right">{onLine&&taskIds.length>1&&<button type="button" className="silo-m-pill silo-ln-others" onClick={()=>setTask(taskIds.find(id=>id!=='atomic')??'cashout')}>Other swaps</button>}{(xmr.opened||solanaOpen)&&<button className="silo-icon-button" onClick={()=>location.reload()} aria-label="Lock wallets"><LockKeyhole size={21} aria-hidden="true"/></button>}{/* Keys live only in this page's memory: reloading locks every wallet; saved payment records are kept. */}<button className="silo-icon-button" onClick={toggleConcealment} aria-pressed={concealed} aria-label={concealed?'Show balance amounts':'Hide balance amounts'}>{concealed?<EyeOff size={21} aria-hidden="true"/>:<Eye size={21} aria-hidden="true"/>}</button></div></header>
   {concealmentError&&persistenceFailed&&<p role="status">{concealmentError}</p>}<SiloReviewVisibilityNotice/>
   {/* Phone quick-access bar: the five things people do most, equal widths. Send is an action (it opens the same Monero Send as Home), not a place; Swap is always listed here and opens its own held or live screen. */}
   <nav className="silo-view-tabs" aria-label="Wallet navigation"><button aria-current={view==='overview'||view==='wallets'?'page':undefined} onClick={()=>showView('overview')}><House size={22} aria-hidden="true"/><span>Home</span></button><button aria-current={view==='send'?'page':undefined} onClick={()=>navigate('send',view==='send'?network:solanaOpen||!xmr.opened?'sol':'xmr')}><ArrowUpRight size={22} aria-hidden="true"/><span>Send</span></button>{views.slice(1).map(({id,label,icon:Icon})=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>showView(id)}><Icon size={22} aria-hidden="true"/><span>{label}</span></button>)}</nav>
   {onFirst&&<SiloFirstRun step={firstStep} setStep={setFirstStep} resumed={firstBack} test={test===true} disclosure={newWalletLine} onReceive={()=>navigate('receive','sol')} onHome={()=>navigate('overview','sol')} onOtherWays={openRestore}/>}
   {view==='overview'&&inApp&&noWallet&&settled&&!onFirst&&welcome}
   {view==='overview'&&!onFirst&&<SiloUnlockHome onOpenWallet={id=>openNetwork(id==='solana'?'sol':id)}/>}
   {(!inApp&&view==='overview'||view==='activity'||!inApp&&view==='wallets'&&network==='sol')&&autoReadsNote}
   {view==='overview'&&!inApp&&<SiloDeviceUnlockOffer/>}
   {view==='overview'&&(!inApp?home:!deckShown&&!noWallet&&!onFirst?appHome:null)}
   {coinHead}
   {inApp&&view==='wallets'&&network==='sol'&&!coinPart&&autoReadsNote}
   {coinPart==='backup'&&<p className="silo-part-lead">A backup file and your passphrase bring this {coinName} wallet back if this phone is lost. Keep the file somewhere safe.</p>}
   {inApp&&view==='receive'&&canReceive.sol&&canReceive.xmr&&<div className="silo-receive-coins" role="group" aria-label="Receive in">{([['sol','Solana','Public'],['xmr','Monero','Private']] as const).map(([id,label,word])=><button key={id} type="button" aria-pressed={network===id} onClick={()=>navigate('receive',id)}><SiloAssetIcon asset={id}/><span><strong>{label}</strong><small>{word}</small></span></button>)}</div>}
   {inApp&&view==='receive'&&<SiloReceiveStep name={network==='xmr'?'Monero':'Solana'} state={receiveState} onBackup={()=>openBackup(network)} onWallet={()=>openNetwork(network)}/>}
   {view==='move'&&!moveEnabled&&<p className="silo-fine" role="status">Moving SOL to private is not available in this build.</p>}
   {view==='send'&&<SiloSendScreen test={test} zone={network==='xmr'?'xmr':'sol'} solanaOpen={solanaOpen} solanaUnverified={solUnverified} solanaNetwork={solanaNetwork} xmrOpened={xmr.opened} xmrState={status} xmrAmount={currentXmrAmount===null?null:siloUnits(currentXmrAmount,12)} publicReport={publicReport??null} concealed={concealed} go={(next,zone)=>navigate(next,zone)}/>}
   {onLine&&<SiloLine concealed={concealed} onWay={()=>navigate('swap','way')} onSee={openNetwork} prices={solanaMainnet&&!test&&quote?.SOL?.usd&&quote?.XMR?.usd?{sol:quote.SOL.usd,xmr:quote.XMR.usd}:null}
    sol={{open:solanaOpen,amount:publicReport?siloDisplayAmount(publicReport.lamports,9):null,atomic:publicReport?.lamports??null,text:solAmount!==null?`${solAmount} SOL`:'Loading',busy:solAmount===null,note:!solanaOpen?'Anyone can look it up.':solAmount===null?'Reading your balance.':'Anyone can look it up.',button:solanaOpen?null:{label:solUnverified?'Verify backup':'Open Solana',go:()=>openNetwork('sol')}}}
    xmr={{open:xmr.opened,amount:siloDisplayAmount(currentXmrAmount,12),atomic:synced?xmr.spendable??null:null,text:currentXmrAmount!==null?`${siloUnits(currentXmrAmount,12)} XMR`:showSaved?`${siloUnits(xmr.cachedAmount as string,12)} XMR`:'Syncing',busy:currentXmrAmount===null&&!xmr.syncError,note:!xmr.opened?'Monero hides it.':xmr.syncError?'Monero could not be checked.':currentXmrAmount===null?showSaved?'Saved balance, not final yet.':'This can take a few minutes.':lockedAtomic!==null&&lockedAtomic!=='0'?`${siloUnits(lockedAtomic,12)} XMR is still settling.`:'Monero hides it.',button:xmr.opened?null:{label:'Open Monero',go:()=>openNetwork('xmr')}}}/>}
   {inApp&&view==='silos'&&<SiloShelfScreen feed={shelfFeed} slot={slot} opened={xmr.opened} context={{total:shelfTotal,fresh:currentXmrAmount!==null,price:xmrUsd,concealed}} go={to=>navigate('silos',to)} back={()=>goBack('silos',shelfUp.to??'index')} onWallet={()=>openNetwork('xmr')}/>}
   {onWay&&atomicEnabled&&<SiloLineWay solOpen={solanaOpen} xmrOpen={xmr.opened} onOpen={openNetwork} details={wayDetails} onDetails={setWayDetails} onDone={()=>goBack('swap','atomic')}/>}
   {view==='swap'&&!onLine&&!onWay&&(!swapHeld||atomicEnabled||usdcTestEnabled)&&taskSelector}
   {view==='wallets'&&network==='evm'&&<div className="silo-network-tabs" role="group" aria-label="Choose wallet network">{[['xmr','Monero',xmrState],['sol','Solana',publicReport?'Connected':'Not checked'],['evm','EVM',evm?'Connected':'Not checked']].map(([id,label,state])=><div className="silo-network-choice" key={id}><button aria-label={label} aria-describedby={`silo-network-status-${id}`} aria-pressed={network===id} onClick={()=>setNetwork(id)}><SiloAssetIcon asset={id==='sol'?'sol':id==='evm'?'evm':'xmr'}/><strong>{label}</strong></button><small id={`silo-network-status-${id}`} className="silo-network-status">{state}</small></div>)}</div>}
   {onLanding?<SiloLanding items={landing.settling} usd={xmrUsd} concealed={concealed} state={!xmr.opened?'locked':offline?'offline':xmr.syncError?'failed':!landing.known?'busy':'open'} onRetry={onRefreshXmr??null} onHome={()=>goBack('overview',network)}/>:<>
   {view==='activity'&&pendingSwap}
   {view==='activity'&&<SiloActivityFeed test={test} activityPage={activityPage} xmrHistory={xmrHistory} owner={solanaOwner} solanaStatus={solanaActivityStatus} onRefresh={onRefreshSolana} onRefreshXmr={onRefreshXmr??undefined} onLoadOlder={onLoadOlder} onOpenSwap={atomicEnabled?()=>setTask('atomic'):undefined} swapsPaused={swapsPaused} concealed={concealed} dayLabel={dayLabel}/>}</>}
   {view==='settings'&&page==='index'&&(inApp?appSettings:settingsIndex)}
   {view==='settings'&&page==='guides'&&<SiloGuides/>}
   {view==='settings'&&page==='contacts'&&<SiloAddressBook/>}
   {view==='settings'&&page==='about'&&aboutPage}
   {inApp&&view==='settings'&&page==='about'&&<SiloMoreAbout onBuild={()=>navigate('settings','build')} onNetworks={()=>openNetwork('evm')} onDevices={()=>navigate('settings','devices')}/>}
   {inApp&&view==='settings'&&page==='lock'&&<><SiloLockNote/><SiloLockScreenChoice/></>}
   {inApp&&view==='settings'&&page==='who'&&<SiloWhoSees onLoading={autoReadsSetting?()=>navigate('settings','loading'):null}/>}
   {inApp&&view==='settings'&&page==='backup'&&<SiloPhoneLost lost={lost} ready={anyOpen} onSave={()=>practise('save')} onPractise={()=>practise('find')} rows={[{id:'sol',name:'Solana',word:solanaOpen||publicReport||solUnverified?backupWord('sol'):unlockRows.some(row=>row.id==='solana')?'Unlock this wallet to back it up':'Not set up yet'},...(xmrOff?[]:[{id:'xmr' as const,name:'Monero',word:xmr.opened?backupWord('xmr'):unlockRows.some(row=>row.id==='xmr')?'Unlock this wallet to back it up':'Not set up yet'}])]} onOpen={openBackup}/>}
   {onPractice&&<SiloLostPractice start={practiseFrom} wallets={walletZones} onBack={()=>goBack('settings','backup')} onHome={()=>navigate('overview','xmr')}/>}
   {view==='settings'&&page==='build'&&<div className="silo-settings-groups">{capabilities}</div>}
   <div className="silo-wallet-controls">{view==='settings'&&<>
    <section id="silo-display" className="exposure-panel silo-setting"><header className="sr-only"><h2>Display</h2><p>How the wallet looks and what it shows on screen.</p></header><div className="silo-setting-body"><div className="silo-setting-row silo-appearance-settings"><div><strong>Appearance</strong><p>Pick how the wallet looks on this device. It does not change networks, keys or saved payments.</p></div><SiloThemeControl/></div><div className="silo-setting-row"><div><strong>Hide amounts</strong><p>Hides balances and amounts on every screen until you show them again.</p></div><button type="button" aria-pressed={concealed} onClick={toggleConcealment}>{concealed?'Show amounts':'Hide amounts'}</button></div></div></section>
    <section id="silo-backup-settings" className="exposure-panel silo-setting"><header><h2>Back up and recover</h2><p>Your encrypted wallet is kept in this browser. Cross-device accounts are still under review.</p></header><div className="silo-setting-body"><div className="silo-setting-row"><div><strong>Keep a verified backup</strong><p>{xmrOff&&(zecSoon||zecOff)?'Monero controls are unavailable in this profile. This does not erase previously saved wallets or replace their backups. Keep your Solana encrypted backup and its original wallet passphrase. Account email login cannot reset or decrypt them.':'Export the encrypted backup, then check it with Verify a backup. The backup tools are inside each native wallet.'}</p></div>{xmrOff&&(zecSoon||zecOff)?badge('off','Backup controls unavailable'):<div className="exposure-actions"><button type="button" disabled={xmrOff} onClick={()=>openNetwork('xmr')}>Monero backup</button></div>}</div><SiloOnePassphrase/></div></section>
    <SiloDeviceUnlockSetting/>
    {autoReadsSetting}
   </>}{children}</div>
   {view==='swap'&&task==='cashout'&&<div className="silo-foot-notes"><p className="silo-fine">Solana trades are public. The XMR side is as private as any Monero payment.</p>{swapMode==='execute'&&<p className="silo-fine">Holding another Solana token? Swap it to SOL first.</p>}</div>}
   {inApp&&<><SiloToasts/><SiloButtonFeel/></>}
   <footer className="silo-app-footer"><a href={`${launchpad}/`}>Built at Grainpad<ArrowUpRight size={12}/></a>{/* Testers bind every result to the exact build they used. */}<span className="silo-build">Build <code>{BUILD_COMMIT?BUILD_COMMIT.slice(0,7):'not recorded (local build)'}</code></span></footer>
  </main>
 </div>;
}
