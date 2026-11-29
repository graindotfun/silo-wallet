'use client';
import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {SiloConfirmMeter,SiloWaitBar,SiloWaitDot} from '@/components/silo-wait';
import type {SiloAtomicNativeBridge} from '@/components/silo-atomic-panel';
import {createSwapEngine,swapActive,directionOf,usdcText,xmrText,SWAP_POLL_MS} from '@/lib/usdc-xmr/engine.mjs';
import {createSiloTestStore} from '@/lib/usdc-xmr/silo-store.mjs';
import {createDeviceStore} from '@/lib/usdc-xmr/device-store.mjs';
/** USDC <-> XMR on TEST ASSETS (Solana devnet test USDC, Monero stagenet), both directions, in Silo's Swap view (#swap/usdc).
 * The same engine as swap.grainpad.fun runs here, in this page: a separate test wallet made on this device signs only the reviewed
 * USDC swap steps (never a Silo mainnet key), and the test wallet with every swap record is saved in ONE row of this wallet's
 * encrypted journal, so it travels in Silo's backup. The relay and the stagenet node are reached at the swap origin over CORS. */
type Engine=ReturnType<typeof createSwapEngine>;
type Rec={kind:string;swapId:string;status:string;result?:string;createdAt:number;quote:{amount:string;xmrAtomic:string;expiresAt:number;direction?:string};[k:string]:unknown};
type Quote={direction:'usdc-xmr'|'xmr-usdc';amount:string;xmrAtomic:string;expiresAt:number;quoteId:string};
type Balances={sol:number|null;usdc:string|null;xmr:{total:string;unlocked:string}|null;solError?:boolean;usdcError?:boolean};
const CONF=10;
const short=(s:string|null|undefined)=>s&&s.length>16?`${s.slice(0,6)}…${s.slice(-6)}`:s??'';
const RESULT:Record<string,[string,string]>={'xmr-received':['Received','test XMR is in your test wallet'],'sol-received':['Received','test USDC is in your test wallet'],'sol-refunded':['USDC back','the escrow returned your test USDC'],
 cancelled:['Nothing was sent','the maker took its USDC back'],'xmr-recovered':['XMR sent back','your test XMR went back to your test wallet'],'quote-expired':['Offer expired','nothing was locked or sent'],
 'bad-terms':['Stopped','the maker escrow did not match, so nothing was paid'],'too-late-to-lock':['Stopped','too late to send safely; nothing was paid'],'lock-not-landed':['Nothing was locked','the lock never reached the network'],'maker-answer-rejected':['Not started','the offer did not check out']};

function steps(r:Rec,view:{phase?:string;confirmations?:number|null}|null,paid:string|null){
 const toXmr=directionOf(r)==='usdc-xmr',conf=view?.confirmations??(r.xmrConfirmations as number|undefined)??null;
 const refund=toXmr?Boolean(r.refundAttemptAt||r.result==='sol-refunded'):Boolean(r.refundSeen||['cancelled','xmr-recovered'].includes(r.result??''));
 const list:[string,boolean][]=toXmr?[
  ['Offer accepted',r.status!=='quoted'],[r.lockSeen?'Test USDC locked in the escrow':r.lockAttemptAt?'Locking your test USDC: sent, not on chain yet, nothing has left your wallet':'Lock your test USDC in the escrow',Boolean(r.lockSeen)],[`Maker sent XMR${conf!==null?` · ${Math.min(conf,CONF)}/${CONF} confirmations`:''}`,conf!==null],
  ['Your device confirmed the XMR',Boolean((r.readyAttempts as unknown[]|undefined)?.length)],['Maker took the USDC',Boolean(r.xmrSweptTxids||view?.phase==='sweeping')],[r.xmrSweptTxids&&r.result!=='xmr-received'?'XMR sent, waiting for a Monero block':'XMR sent to your test wallet',Boolean(r.xmrSweptTxids)],['XMR in your test wallet (in a block)',r.result==='xmr-received']]
 :[['Offer accepted',r.status!=='quoted'],['Maker locked test USDC for you',Boolean(r.refunder)],[`You sent XMR${conf!==null&&paid?` · ${Math.min(conf,CONF)}/${CONF} confirmations`:''}`,Boolean(paid)],
  ['Maker confirmed your XMR',Boolean(r.claimAttemptAt)],['You claimed the USDC',Boolean(r.claimAttemptAt)],['USDC in your test wallet',r.result==='sol-received']];
 const shown=refund?[...list.filter(([,d])=>d),[toXmr?'Refund sent':'Maker took its USDC back',true] as [string,boolean],[toXmr?'USDC back in your test wallet':'Your XMR',['sol-refunded','cancelled','xmr-recovered'].includes(r.result??'')] as [string,boolean]]:list;
 const at=shown.findIndex(([,d])=>!d);
 return {shown,at,conf,refund};
}

// Nothing of this test swap runs until the user opens its tab (#swap/usdc) in this unlocked session: no devnet, swap-origin or
// stagenet request for a user who never looks at it. Once opened it keeps running while the wallet stays open, so a swap in flight continues.
const subscribeHash=(changed:()=>void)=>{window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);};
const onUsdcTab=()=>window.location.hash==='#swap/usdc';
export function SiloUsdcTestPanel({enabled,acceptsNew=true,swapOrigin,solanaRpc,bridge}:{enabled:boolean;acceptsNew?:boolean;swapOrigin:string|null;solanaRpc:string|null;bridge:SiloAtomicNativeBridge|null}){
 const engine=useRef<Engine|null>(null),refreshRef=useRef<(()=>void)|null>(null);
 const onTab=useSyncExternalStore(subscribeHash,onUsdcTab,()=>false),[opened,setOpened]=useState(false);
 useEffect(()=>{if(onTab)setOpened(true);},[onTab]);
 const locked=bridge===null;
 useEffect(()=>{setOpened(onUsdcTab());},[locked]);
 const [ready,setReady]=useState(false),[tick,setTick]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [direction,setDirection]=useState<'usdc-xmr'|'xmr-usdc'>('usdc-xmr'),[amount,setAmount]=useState('0.003'),[quote,setQuote]=useState<Quote|null>(null),[agree,setAgree]=useState(false);
 // The refund request is saved in the encrypted wallet before the record changes, which can take minutes: say so at once.
 const [asking,setAsking]=useState<{id:string;engine:unknown}|null>(null);
 const [limits,setLimits]=useState<{maxXmrAtomic:string;maxXmr:string}>({maxXmrAtomic:'20000000000',maxXmr:'0.02'});
 const [balances,setBalances]=useState<Balances|null>(null),[open,setOpen]=useState<string|null>(null),[faucetNote,setFaucetNote]=useState('');
 const now=useSyncExternalStore(cb=>{const t=setInterval(cb,1000);return()=>clearInterval(t);},()=>Math.floor(Date.now()/1000),()=>0);
 // One engine per unlocked wallet SESSION. The wallet republishes its bridge object whenever it is busy or a review opens, including on
 // every save this engine makes, so the engine must not be keyed on that object: it reads the latest bridge through a ref and is
 // rebuilt only for a new session (sessionKey changes on lock) and dropped when Silo locks (the bridge goes away).
 const bridgeRef=useRef(bridge);bridgeRef.current=bridge;
 const sessionKey=bridge?bridge.sessionKey??0:null;
 useEffect(()=>{
  if(!enabled||!opened||sessionKey===null||!swapOrigin||!solanaRpc){engine.current=null;setReady(false);return;}
  setError(''); // a message from the previous session (for example "Silo is locked.") does not follow into this one
  let live=true,timer:ReturnType<typeof setInterval>|undefined,balTimer:ReturnType<typeof setInterval>|undefined,unsub:(()=>void)|undefined,wake:(()=>void)|undefined,stopEngine:(()=>void)|undefined;
  (async()=>{
   const device=await createDeviceStore().catch(()=>null);
   // The effective per-swap limit from the swap service (its test ceiling and the maker's published maximum, whichever is smaller).
   void fetch(`${swapOrigin}/api/config`,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'}).then(r=>r.json()).then((raw:unknown)=>{const l=(raw as {limits?:{maxXmrAtomic?:string;maxXmr?:string}}|null)?.limits;if(live&&l&&/^\d{1,18}$/.test(l.maxXmrAtomic??'')&&typeof l.maxXmr==='string')setLimits({maxXmrAtomic:l.maxXmrAtomic as string,maxXmr:l.maxXmr});}).catch(()=>{});
   const post=async(action:string,body:unknown)=>{const r=await fetch(`${swapOrigin}/api/maker/${action}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
    const j=await r.json().catch(()=>({error:'The test swap service did not answer.'})) as {error?:string};if(!r.ok)throw Object.assign(Error(j.error??'Request failed.'),{userFacing:true});return j;};
   const e=createSwapEngine({store:createSiloTestStore({bridge:{records:()=>{const b=bridgeRef.current;return b&&(b.sessionKey??0)===sessionKey?b.records():[];},saveRecord:(record:never)=>{const b=bridgeRef.current;if(!b||(b.sessionKey??0)!==sessionKey)return Promise.reject(Error('Silo is locked.'));return b.saveRecord(record);}},device:device as never}),post,loadSdk:async()=>(await import('@/lib/silo/browser-sdk.mjs')).loadXmrBrowserSdk(true),xmrUri:swapOrigin,publicRpc:solanaRpc});
   stopEngine=()=>e.stop();
   await e.init();if(!live){e.stop();return;}
   engine.current=e;setReady(true);unsub=e.subscribe(()=>setTick(n=>n+1));
   const active=e.records().find(swapActive);if(active)setOpen(active.swapId);
   void e.tickAll();timer=setInterval(()=>void e.tickAll(),SWAP_POLL_MS);
   // Each balance as soon as it is read (Solana never waits for the Monero sync); a refresh keeps the previous values.
   const refresh=()=>{void e.balances((part:Record<string,unknown>)=>{if(!live)return;setBalances(prev=>{const n={...(prev??{sol:null,usdc:null,xmr:null})} as Balances;
    if('sol' in part){if(part.sol!=null)n.sol=part.sol as number;n.solError=part.sol==null;}
    if('usdc' in part){if(part.usdc!=null)n.usdc=part.usdc as string;n.usdcError=part.usdc==null;}
    if('xmr' in part&&part.xmr!=null)n.xmr=part.xmr as Balances['xmr'];return n;});}).catch(()=>{});};
   refreshRef.current=refresh;refresh();balTimer=setInterval(refresh,60000);
   // A hidden tab's timers slow to about once a minute: check at once when it comes back. tickAll never overlaps a running pass.
   wake=()=>{if(document.visibilityState==='visible'){void e.tickAll();refresh();}};document.addEventListener('visibilitychange',wake);window.addEventListener('pageshow',wake);window.addEventListener('online',wake);
  })().catch(failure=>{if(live)setError(failure instanceof Error?failure.message:'The test swap could not start.');});
  // Stop the engine itself, not only its timers: a pass already running (a Monero scan can take minutes) must not sign, send or
  // save after Silo locks or the bridge changes, while the next engine starts on the same store.
  return()=>{live=false;stopEngine?.();if(wake){document.removeEventListener('visibilitychange',wake);window.removeEventListener('pageshow',wake);window.removeEventListener('online',wake);}if(timer)clearInterval(timer);if(balTimer)clearInterval(balTimer);refreshRef.current=null;unsub?.();engine.current=null;setReady(false);};
 },[enabled,opened,sessionKey,swapOrigin,solanaRpc]);
 const records=useMemo(()=>(engine.current?.records()??[]) as unknown as Rec[],[tick,ready]);
 if(!enabled)return null;
 const e=engine.current,wallet=e?.wallet();
 const quoteLive=quote!==null&&now<quote.expiresAt-5;
 async function getQuote(){
  if(!e||busy||!acceptsNew)return;setError('');setQuote(null);setAgree(false);
  if(!/^\d{1,4}(\.\d{1,12})?$/.test(amount)||Number(amount)<=0){setError('Enter an XMR amount, for example 0.003.');return;}
  {const [w,f='']=amount.split('.');if(BigInt(w)*1_000_000_000_000n+BigInt((f+'000000000000').slice(0,12))>BigInt(limits.maxXmrAtomic)){setError(`This test swap takes up to ${limits.maxXmr} XMR.`);return;}}
  setBusy(true);try{setQuote(await e.quote(direction,amount) as Quote);}catch(failure){setError(failure instanceof Error?failure.message:'No offer right now.');}finally{setBusy(false);}
 }
 async function start(){
  if(!e||!quote||!quoteLive||!agree||busy||!acceptsNew)return;setBusy(true);setError('');
  try{const id=await e.start(quote);setQuote(null);setAgree(false);setOpen(id);void e.tickAll();}
  catch(failure){setError(failure instanceof Error?`${failure.message} Nothing was sent.`:'The swap did not start. Nothing was sent.');}finally{setBusy(false);}
 }
 async function faucet(){
  if(!e)return;setFaucetNote('');try{await e.faucet();setFaucetNote('Test funds are on their way. Test XMR is spendable after 10 Monero confirmations (about 20 minutes).');}
  catch(failure){setFaucetNote(failure instanceof Error?failure.message:'The test faucet did not answer.');}
 }
 const current=open?records.find(r=>r.swapId===open)??null:null;
 return <section id="silo-usdc-test" className="exposure-panel sx" aria-labelledby="silo-usdc-heading" data-stage={current?'active':quote?'quote':'start'}>
  <h2 id="silo-usdc-heading" className="sx-vh">Swap USDC and XMR, test assets</h2>
  <div className="silo-inset sx-now" data-tone="warn" role="status"><p className="sx-now-k">Test assets</p><p className="sx-now-b">Solana devnet test USDC and Monero stagenet XMR. They have no value and cannot be redeemed. A separate test wallet on this device does this swap; your real Silo wallets are not used.</p></div>
  {!bridge&&<div className="sx-main"><div className="silo-inset sx-now sx-lockedbox" data-tone="warn"><p className="sx-now-k">Silo is locked</p><p className="sx-now-t">Open your Monero wallet to use the test swap</p><p className="sx-now-b">Test swaps are saved, encrypted, in your Monero wallet&apos;s backup. A swap in progress continues as soon as it is open.</p></div></div>}
  {bridge&&!ready&&!error&&<div className="sx-main"><div className="silo-inset sx-now" data-wait="" aria-busy><SiloWaitBar/><p className="sx-now-t"><SiloWaitDot/>Opening your test wallet</p></div></div>}
  {error&&<p role="alert" className="exposure-error">{error}</p>}
  {ready&&current&&(()=>{const r=current,view=e?.view(r.swapId) as {phase?:string;confirmations?:number|null;notice?:string}|null,paid=(r.xmrLockTxid as string|undefined)??e?.journalOf(r.swapId)?.txid??null;
   const {shown,at,conf,refund}=steps(r,view,paid),final=!swapActive(r),toXmr=directionOf(r)==='usdc-xmr',watching=!toXmr&&r.status==='watching';
   const canRefund=toXmr&&!final&&Boolean(r.lockSeen)&&!((r.readyAttempts as unknown[]|undefined)?.length||r.readyAttemptAt||r.refundAttemptAt||r.userRefundRequested);
   const head=final?RESULT[r.result??'']??['Finished','']:watching?['The maker took its USDC back','Silo keeps watching in case your test XMR still arrives, and brings it back']:refund?['Refund in progress','your funds are on their way back']:['In progress','each step is read from the chains by this device'];
   return <div className="sx-main" data-swap={r.swapId.slice(0,8)} aria-label="Test swap progress">
    <p className="sx-sum"><span className="sx-id">Test swap {r.swapId.slice(0,4).toUpperCase()}</span><span className="sx-flow sx-amounts"><span>{toXmr?`${usdcText(r.quote.amount)} USDC`:`${xmrText(r.quote.xmrAtomic)} XMR`}</span><span aria-label="to">→</span><span>{toXmr?`${xmrText(r.quote.xmrAtomic)} XMR`:`${usdcText(r.quote.amount)} USDC`}</span></span></p>
    <div className={final?'silo-window sx-now':'silo-inset sx-now'} data-zone={final?'private':undefined} data-tone={final?'act':'wait'} data-wait={final?undefined:''} aria-busy={final?undefined:true} data-now-card>
     {!final&&<SiloWaitBar/>}
     <p className="sx-now-k">{final?'Done':'Now'}</p><p className="sx-now-t" role="status">{!final&&<SiloWaitDot/>}{head[0]}</p>
     {!final&&!refund&&conf!==null&&conf<CONF&&<SiloConfirmMeter className="sx-meter silo-wait-meter" value={Math.min(conf,CONF)} target={CONF} label={`${Math.min(conf,CONF)} of ${CONF} Monero confirmations`}/>}
     <p className="sx-now-b">{head[1]}.{final?'':!toXmr&&!paid&&!watching?' Keep Silo open and unlocked until your test XMR is sent. If Silo locks first, nothing is sent and the maker takes its USDC back.':' You can close Silo: the swap is saved in your wallet and continues when you open it again.'}</p>
     {view?.notice&&!final&&<p className="sx-now-n">{view.notice}</p>}
     {Boolean(r.userRefundRequested)&&!final&&<p className="sx-now-n">Refund requested. It is sent on the next check.</p>}
    </div>
    <ol className="sx-line" aria-label="Swap steps">{shown.map(([label,done],i)=><li key={label} data-state={done?'done':i===at&&!final?'now':'next'}><span className="sx-dot" aria-hidden="true">{done?'✓':null}</span><span className="sx-step"><span>{label}</span></span></li>)}</ol>
    {canRefund&&(asking&&asking.id===r.swapId&&asking.engine===e?<><button type="button" className="sx-go" disabled aria-busy>Saving your refund request</button><p className="sx-now-n" role="status">Your click was received. Keep Silo open and unlocked; saving can take a few minutes.</p></>:<button type="button" className="sx-go" onClick={()=>{if(!e)return;setError('');setAsking({id:r.swapId,engine:e});void e.requestRefund(r.swapId).catch(f=>{setAsking(null);setError(f instanceof Error?f.message:'Refund not possible now.');});}}>Take my test USDC back</button>)}
    {(final||watching)&&<button type="button" className="silo-primary sx-go" data-primary onClick={()=>{setOpen(null);refreshRef.current?.();}}>Start another test swap</button>}
    <details className="sx-more"><summary><span>Escrow and addresses</span></summary><dl className="sx-kv"><div><dt>Escrow (devnet)</dt><dd><code className="exposure-address">{String(r.pda??'')}</code></dd></div><div><dt>Split-key address (stagenet)</dt><dd><code className="exposure-address">{String(r.jointAddress??'')}</code></dd></div></dl></details>
   </div>;})()}
  {ready&&!current&&!acceptsNew&&<div className="sx-main"><p className="sx-now-n" role="status">New test swaps are paused. Swaps you already started finish here, and refunds still work.</p></div>}
  {ready&&!current&&acceptsNew&&<div className="sx-main">
   <div className="silo-selector" role="radiogroup" aria-label="Direction">{(['usdc-xmr','xmr-usdc'] as const).map(d=><button key={d} type="button" role="radio" aria-checked={direction===d} onClick={()=>{setDirection(d);setQuote(null);setAgree(false);}}>{d==='usdc-xmr'?'USDC → XMR':'XMR → USDC'}</button>)}</div>
   <div className="silo-window sx-leg sx-input" data-zone="private"><div className="sx-leg-head"><span id="sx-usdc-amount">{direction==='usdc-xmr'?'XMR to receive':'XMR to send'}</span></div>
    <div className="sx-leg-row"><label className="sx-amount"><span className="sx-vh">{direction==='usdc-xmr'?'XMR to receive':'XMR to send'}</span><input inputMode="decimal" enterKeyHint="done" placeholder="0" value={amount} disabled={busy} onChange={event=>{setAmount(event.target.value.trim());setQuote(null);setAgree(false);}}/></label><span className="sx-unit">XMR</span></div>
    <p className="sx-cap">Up to {limits.maxXmr} XMR per test swap.</p></div>
   {quote&&<div className="silo-inset sx-terms"><dl className="sx-kv">
    <div className="is-key"><dt>{quote.direction==='usdc-xmr'?'You pay':'You send'}</dt><dd>{quote.direction==='usdc-xmr'?`${usdcText(quote.amount)} test USDC`:`${xmrText(quote.xmrAtomic)} test XMR`}</dd></div>
    <div className="is-key"><dt>You receive</dt><dd>{quote.direction==='usdc-xmr'?`${xmrText(quote.xmrAtomic)} test XMR`:`${usdcText(quote.amount)} test USDC`}</dd></div>
    <div><dt>Fees</dt><dd>{quote.direction==='usdc-xmr'?'Solana fees under 0.0001 SOL, a refundable 0.005 SOL deposit, and about 0.00003 XMR to move the XMR to your test wallet.':'About 0.00003 XMR Monero fee on top. The maker pays the Solana fees.'}</dd></div>
    <div><dt>Offer valid</dt><dd>{quoteLive?`${Math.floor((quote.expiresAt-now)/60)}:${String((quote.expiresAt-now)%60).padStart(2,'0')}`:'expired'}</dd></div></dl>
    <label className="sx-agree"><input type="checkbox" checked={agree} disabled={!quoteLive} onChange={event=>setAgree(event.target.checked)}/> {quote.direction==='usdc-xmr'?`I agree to lock ${usdcText(quote.amount)} test USDC for ${xmrText(quote.xmrAtomic)} test XMR. Until my device confirms the XMR, I can take the USDC back.`:`I agree to send ${xmrText(quote.xmrAtomic)} test XMR for ${usdcText(quote.amount)} test USDC, after my device checks the maker's escrow.`}</label></div>}
   {quote&&quoteLive?<button type="button" className="silo-primary sx-go" data-primary disabled={busy||!agree} aria-busy={busy||undefined} onClick={()=>void start()}>{busy?'Starting…':quote.direction==='usdc-xmr'?`Confirm and lock ${usdcText(quote.amount)} USDC`:`Confirm and send ${xmrText(quote.xmrAtomic)} XMR`}</button>
    :<button type="button" className="silo-primary sx-go" data-primary disabled={busy} aria-busy={busy||undefined} onClick={()=>void getQuote()}>{busy?'Getting offer…':quote?'Get a new offer':'Get offer'}</button>}
   <details className="sx-more"><summary><span>Your test wallet</span><span className="sx-more-k">{balances?.usdc!=null?`${usdcText(balances.usdc)} USDC`:''}</span></summary><dl className="sx-kv">
    <div><dt>Solana devnet</dt><dd><code className="exposure-address">{short(wallet?.solana)}</code></dd></div><div><dt>Monero stagenet</dt><dd><code className="exposure-address">{short(wallet?.monero)}</code></dd></div>
    <div><dt>Test USDC</dt><dd>{balances?.usdc!=null?<>{usdcText(balances.usdc)}{balances.usdcError&&' (could not refresh, retrying)'}</>:balances?.usdcError?'Could not read it. Retrying every minute.':<><SiloWaitDot/>Loading</>}</dd></div>
    <div><dt>Devnet SOL</dt><dd>{balances?.sol!=null?<>{(balances.sol/1e9).toFixed(4)}{balances.solError&&' (could not refresh, retrying)'}</>:balances?.solError?'Could not read it. Retrying every minute.':<><SiloWaitDot/>Loading</>}</dd></div>
    <div><dt>Test XMR</dt><dd>{(()=>{const st=e?.xmrStatus().phase;return balances?.xmr?<>{xmrText(balances.xmr.unlocked)} spendable{st==='syncing'&&<> <SiloWaitDot/>updating</>}{st==='error'&&' (could not refresh, retrying)'}</>:st==='error'?'Could not reach the Monero network. Retrying every minute.':<><SiloWaitDot/>Syncing with stagenet. The first time on a device takes a few minutes.</>;})()}</dd></div></dl>
    <button type="button" className="sx-go" onClick={()=>void faucet()}>Get test funds</button>{faucetNote&&<p className="sx-now-n" role="status">{faucetNote}</p>}</details>
   {records.length>0&&<details className="sx-more"><summary><span>Earlier test swaps</span></summary><ul className="sx-steplist">{records.slice(0,10).map(r=><li key={r.swapId}><button type="button" className="sx-text" onClick={()=>setOpen(r.swapId)}>{directionOf(r)==='usdc-xmr'?`${usdcText(r.quote.amount)} USDC → ${xmrText(r.quote.xmrAtomic)} XMR`:`${xmrText(r.quote.xmrAtomic)} XMR → ${usdcText(r.quote.amount)} USDC`} · {swapActive(r)?'in progress':RESULT[r.result??'']?.[0]??r.result}</button></li>)}</ul></details>}
  </div>}
 </section>;
}
