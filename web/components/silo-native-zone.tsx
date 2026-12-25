'use client';
import {siloWhy} from '@/lib/silo/button-feel.mjs';
import {siloNativeSubmissionPresentation} from '@/lib/silo/native-submission-presentation.mjs';
import {readSiloContacts} from '@/lib/silo/contacts.mjs';
import {attachSiloContacts} from '@/lib/silo/contacts-backup.mjs';
import type {SiloContact} from './silo-contacts';
import {SiloContactAssist} from './silo-contacts';
import {siloFailureReason} from '@/lib/silo/failure-reason.mjs';
import {SiloFaultText} from './silo-fault-text';
import {siloOverCap} from '@/lib/silo/app-words.mjs';
import {stopLockScreen} from '@/lib/silo/lock-screen.mjs';
import {SiloSecretField} from './silo-secret-field';
import {SiloFileThenPassphrase} from './silo-file-then-passphrase';
import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {siloWhen} from '@/lib/silo/when.mjs';
import {SiloDeviceUnlockButton} from './silo-device-unlock';
import {SiloMoneyAnimation,useSiloMoneyAnimationDismiss} from './silo-money-animation';
import {xmrSendMoneyPhase} from '@/lib/silo/money-animation.mjs';
import {SiloXmrFeeEstimate,type XmrFeeEstimator} from './silo-xmr-fee-estimate';
import {SiloAddressText} from './silo-address-text';
import {SiloCustodyNote} from './silo-custody-note';
import {siloSettle,useSiloFirstOffer,useSiloFirstWallets,type SiloFirstVerdict} from './silo-first-wallets';
import {publishSwapChange,siloSwapRunning} from '@/lib/silo/swap-in-file.mjs';
import {siloPageOrigin} from '@/lib/silo/page-origin.mjs';
import {emptyShelf,publishShelf,readShelf,sealedShelf,type SiloShelf} from '@/lib/silo/shelf.mjs';
import {siloLargeShare} from '@/lib/silo/large-share.mjs';
import {SiloXmrConfirmations} from './silo-xmr-confirmations';
import {SiloOwnNodeLink,SiloOwnNodePanel,useSiloOwnNode} from './silo-own-node';
import {xmrLockedAmount,xmrPendingIncoming,xmrPendingOutgoing,xmrNextUnlockMinutes,xmrLockedSentence} from '@/lib/silo/xmr-confirmations.mjs';
import {useSiloBalanceVisibility,SiloHiddenAmount,SiloReviewVisibilityNotice} from './silo-balance-visibility';
import {siloNativeTransferCosts} from '@/lib/silo/native-transfer-costs.mjs';
import {siloNativeCapabilityProblem,probeSiloNativeStorage} from '@/lib/silo/native-capabilities.mjs';
import {siloPrepareExchangeAddress} from '@/lib/silo/get-xmr-handoff.mjs';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createSecretViewFence} from '@/lib/silo/secret-view-fence.mjs';
import {ArrowDownLeft,ArrowUpRight,Link2,CircleAlert,Check,Download,History,LockKeyhole,RefreshCw,Repeat} from 'lucide-react';
import {sealSilo,openSilo,describeSiloEnvelope} from '@/lib/silo/local-envelope.mjs';
import {siloStore,assertSiloSlotAvailable} from '@/lib/silo/local-store.mjs';
import {siloEncryptedBackupIdentity,readSiloBackupStatus,recordSiloBackupEvent,readSiloRecoveryProof,recordSiloRecoveryProof,clearSiloRecoveryProof} from '@/lib/silo/backup-status.mjs';
import {boundedSiloBackup} from '@/lib/silo/backup-budget.mjs';
import {persistDepositMeta,readPersistedDepositMeta} from '@/lib/silo/conversion-deposit-meta.mjs';
import {useSiloHydrated,siloReadyState} from './silo-hydrated';
import {useSiloSharedPassphrase} from './silo-shared-passphrase';
import {SiloBetaReviewLine,type SiloBeta} from './silo-beta';
import {assertSiloBetaAction} from '@/lib/silo/beta-guard.mjs';
import {siloBetaFreshness} from '@/lib/silo/beta-live-state.mjs';
import type {SILO_PAYMENT_AUTHORITIES} from '@/lib/silo/payment-authority.mjs';
import {siloBackupPart,siloBackupExportId,siloBackupFileName} from '@/lib/silo/unified-backup.mjs';
import {forgetSiloFile,noteSiloFileCheck,useSiloBackupParts,prepareSiloBackupDownload,startSiloBackupSave,siloNativeSaveMessage,SiloBackupExportStatus,type SiloBackupExport,type SiloBackupDownload} from './silo-backup-parts';
import {siloSaveReceiptApplies} from '@/lib/silo/backup-save-receipt.mjs';
import {siloNativeVaultWrap} from '@/lib/silo/native-vault-wrap.mjs';
import {SiloWaitDot} from './silo-wait';
import {siloBackupFileNote} from '@/lib/silo/unified-backup.mjs';
import {recoverSiloOffline,verifySiloBackup,siloAcceptReceiveState,siloBackupProvesRecovery} from '@/lib/silo/offline-recovery.mjs';
import {trackReceiveIssuance} from '@/lib/silo/receive-issuance.mjs';
import {siloNewReceiveAddress} from '@/lib/silo/new-receive.mjs';
import {siloDisclosure} from '@/lib/silo/disclosures.mjs';
import {acquireSiloSession} from '@/lib/silo/session-lock.mjs';
import {siloUnits,siloAmount} from '@/lib/silo/amounts.mjs';
import {bindSiloIdleLock} from '@/lib/silo/idle-lock.mjs';
import {SiloReceiveAddress} from './silo-receive-address';
import {SiloXmrRequests,type SiloRequestWallet} from './silo-xmr-requests';
import {siloPassphraseProblem} from '@/lib/silo/passphrase-strength.mjs';
import {SiloNativeWorkspaceHeader} from './silo-native-workspace';
import {SiloPriceChart} from './silo-price';
import {SiloMovePrivate} from './silo-move-private';
import {siloLoadCategory} from '@/lib/silo/integrity.mjs';
import {useSiloAccountSigning} from './silo-account-signing';
import {createSiloConversionRecovery} from '@/lib/silo/conversion-recovery.mjs';
import type {SiloAtomicNativeBridge} from './silo-atomic-panel';
import type {SiloConversionNativeBridge} from './silo-conversion-panel';
import {createXmrAccountActions} from '@/lib/silo/xmr-account-actions.mjs';
import {createPoolHolder,createWatchPool} from '@/lib/silo/xmr-watch-pool.mjs';
import {siloPartDigest,siloXmrRecoveryDigest} from '@/lib/silo/one-passphrase-flow.mjs';
import {siloOpenMark} from '@/lib/silo/open-timing.mjs';

type Review={network:string;asset:string;address:string;amount:string;fee:string};
type Draft={review:Review;consent:string;submit:(consent:string,persist:()=>Promise<unknown>)=>Promise<string>;attempted?:boolean;returnedIdentifier?:string|null;submissionEvidence?:{attempted:boolean;returnedIdentifier:string|null};failed?:boolean;cancel:()=>void};
type PoolBalances={orchard:{amount:string|null;unlocked:string|null};ironwood:{amount:string|null;unlocked:string|null}};
type PaymentStatus={confirmations:number|null;target:number;status:string};
type History={coverage:string;rows:{id:string;height:number|null;timestamp?:number|null;incoming:string|null;outgoing:string|null;selfTransfer?:boolean;balanceDelta:string|null;fee:string|null;confirmations:number|null;status:string}[]};
type NativeWallet={incomingStatus?:(txid:string,expect:{address:string;minimumAtomic:string})=>Promise<{found:boolean;confirmations:number|null;spendable:boolean}>;estimateFee?:XmrFeeEstimator;history:()=>Promise<History>;paymentStatus?:()=>Promise<PaymentStatus|null>;resendAvailable?:()=>boolean;reconcile:(persist:()=>Promise<unknown>)=>Promise<'confirmed'|'failed'|'reported-failed'|false>;release:(persist:()=>Promise<unknown>)=>Promise<boolean>;cancelByConflict?:(persist:()=>Promise<unknown>)=>Promise<string>;pending:()=>Draft|null;receive:()=>Promise<string>;newReceive?:()=>Promise<string>;newExchangeReceive?:()=>Promise<string>;balance:()=>Promise<{amount:string|null;unlocked:string|null;status?:string;pools?:PoolBalances}>;sync:()=>Promise<unknown>;backup:()=>Promise<unknown>;prepare:(input:{address:string;amount:string})=>Promise<Draft>;close:()=>Promise<unknown>;incomingOf?:(hash:string)=>Promise<{hash:string;confirmed:boolean;confirmations:number|null;failed:boolean;transfers:{address:string;amount:string}[]}|null>};
export type SiloBalanceState={amount:string|null;spendable?:string|null;coverage:string;opened:boolean;syncError?:string|null;lastCheckedAt?:number|null;cachedAmount?:string|null;cachedAt?:number|null;needsBackup?:boolean};
// Wallet files are loaded before any wallet is created, restored or changed; each category names what the person can do.
const loadMessages:Record<string,string>={session:'This site refused the wallet files for this browser session. If the site asks you to sign in, sign in again, then reload. No wallet was created or changed.',unreachable:'The wallet files could not be reached: a network failure or a redirect, which Silo refuses. Check the connection and reload. No wallet was created or changed.',unavailable:'The site did not deliver the wallet files. Reload later. No wallet was created or changed.',integrity:'The wallet files did not match this release, so nothing was run. Do not retry; report this. No wallet was created or changed.',isolation:'This page was delivered without the browser isolation the wallet engine requires, so wallets cannot open here. No wallet was created or changed.'};
// Any other failure names the step that failed, so a report can say where without sharing wallet data. Nothing is written before 'save'.
const stageMessages={session:'This browser could not reserve the wallet for this tab. Close other Silo tabs or reload, then try again.',storage:"This browser's local wallet storage could not be read. Reload the page and try again. Nothing was changed.",decrypt:'Nothing was decrypted. Check the passphrase and that the backup is for this network.',backup:'The backup decrypted, but its recovery details are incomplete. Nothing was changed; keep this backup.',engine:'The wallet engine did not start. Reload and try again. No wallet was created or changed.',wallet:'The wallet engine or node check could not open this wallet. The encrypted backup in this browser is unchanged. Check the node and network, reload, and try again.',save:'The wallet opened, but its encrypted backup could not be saved. Keep your previous backup, reload and try again.'};
// A decryption failure says which check failed, plus passphrase shape flags (never its content or length), so a report can locate it.
function decryptMessage(failure:unknown,passphrase:string,stored:string){
 const reason=(failure as {siloDecrypt?:string}|null)?.siloDecrypt??'unknown';
 const flags=[passphrase!==passphrase.trim()&&'space',/[^\x20-\x7e]/.test(passphrase)&&'nonascii',passphrase.normalize('NFC')!==passphrase&&'nfd'].filter(Boolean);
 const text=reason==='auth'?'Nothing was decrypted: this passphrase does not open this backup. Enter it exactly as it was set, including keyboard language, capital letters and spaces. The backup is unchanged.':reason==='key'?'Nothing was decrypted: the passphrase could not be used. The backup is unchanged.':'The stored backup could not be read. Nothing was changed; keep this backup and report the code below.';
 return `${text} [silo:decrypt:${[reason,...flags].join(':')}] [backup:${stored||'unread'}]`;
}
function siloLoadMessage(failure:unknown){const category=siloLoadCategory(failure);return category?loadMessages[category]:null;}

// Associates a staged review with the cross-chain order it deposits for. The WeakMap alone does not survive a
// reload, lock/unlock or another tab taking over -- opened.pending() (restoring a signed-but-unconfirmed payment
// from the wallet engine's own persisted state) returns a NEW JS object each time the wallet opens, so the old
// WeakMap entry is unreachable (Sol/Opus review, 29 Oct 2026: this silently dropped the order's own deadline
// enforcement at submit() after a reload). persistDepositMeta (lib/silo/conversion-deposit-meta.mjs) persists
// {orderId, expiresAt, address, amountAtomic} across exactly that boundary -- restored right where
// opened.pending() itself is restored, and cleared wherever the deposit's own lifecycle concludes (confirmed,
// released, or discarded). Only one XMR deposit can be staged at a time (prepareDeposit refuses while `draft` is
// open), so one fixed key is sufficient -- no id is needed to pick among several.
//
// Opus's follow-up round, same date: the first version's submit()-time check only enforced the deadline when a
// WeakMap entry happened to be present -- a MISSING or CORRUPT persisted record after a reload silently skipped
// the check instead of refusing. depositMetaFor() below is the single place that resolves what's known about a
// draft's deposit obligation, in three distinct outcomes: a confirmed match (bound WeakMap entry, or a persisted
// record whose address+amountAtomic match this exact draft) enforces the real deadline; nothing persisted at all
// means this is an ordinary, non-deposit payment with no obligation; anything else (persisted but unreadable, or
// present but bound to a DIFFERENT address/amount than this draft) is treated as an unverifiable obligation and
// refuses -- never silently allowed through.
type DepositMeta={orderId:string;expiresAt:number;address:string;amountAtomic:string};
// How long a no-bridge swap step waits for a busy Monero wallet (a sync, export or payment) before reporting it busy.
const SILO_ATOMIC_WALLET_WAIT_MS=120000;
const depositMeta=new WeakMap<Review,DepositMeta>();
// Opus's round-5 review: a single global persisted key meant opening, confirming or cancelling a payment in a
// DIFFERENT zone/network render of this same component (ZEC, or XMR stagenet) cleared the XMR mainnet deposit's
// own record -- the exact fail-open this whole mechanism exists to prevent, reached a different way. `scope`
// (zone+network, e.g. 'xmr:mainnet') is now required everywhere this module touches persisted deposit state, so
// each render only ever reads or clears its own.
function depositMetaFor(review:Review,scope:string):{kind:'none'}|{kind:'unverifiable'}|{kind:'bound';meta:DepositMeta}{
 const bound=depositMeta.get(review);
 if(bound)return {kind:'bound',meta:bound};
 const persisted=readPersistedDepositMeta(scope);
 if(persisted===undefined)return {kind:'none'};
 if(persisted===null)return {kind:'unverifiable'};
 const amount=atomicOfStatic(review.amount);
 if(persisted.address!==review.address||amount===null||persisted.amountAtomic!==amount.toString())return {kind:'unverifiable'};
 return {kind:'bound',meta:persisted};
}
function atomicOfStatic(units:unknown):bigint|null{try{return typeof units==='string'&&units?siloAmount(units,12):null;}catch{return null;}}
// Opus's round-7 review (N-3): the cleanup after a failed/superseded prepare() must not blindly clear whatever
// is currently persisted under this scope -- localStorage is shared across tabs (and this component's own
// retries), so a SECOND, now-valid deposit staged in the same scope while the first prepare() was still in
// flight would otherwise have its own just-written record wiped by the first operation's own failure cleanup.
// Only clears when the persisted value still deep-equals exactly what THIS operation itself wrote.
function clearOwnDepositMeta(written:DepositMeta,scope:string){
 const current=readPersistedDepositMeta(scope);
 if(current&&typeof current==='object'&&JSON.stringify(current)===JSON.stringify(written))persistDepositMeta(null,scope);
}
export function SiloNativeZone({zone,node:configuredNode,network,release,reviewedOrigin,onBalance,onIdentity,onXmrSession,onConversionBridge,onAtomicBridge,atomicEnabled=false,atomicRecovery=false,onHistory,prices=false,getXmrEnabled=false,beta=null,paymentAuthority='held',registerRefresh}:{registerRefresh?:(refresh:(()=>Promise<'updated'|'failed'|'skipped'>)|null)=>void;paymentAuthority?:(typeof SILO_PAYMENT_AUTHORITIES)[number];onAtomicBridge?:(bridge:SiloAtomicNativeBridge|null)=>void;atomicEnabled?:boolean;atomicRecovery?:boolean;onConversionBridge?:(bridge:SiloConversionNativeBridge|null)=>void;onHistory?:(rows:History['rows']|null)=>void;onIdentity?:(identity:{primaryAddress:string;restoreHeight:number}|null)=>void;onXmrSession?:(session:unknown)=>void;beta?:SiloBeta|null;getXmrEnabled?:boolean;zone:'xmr'|'zec';node:string;network:string;release:{ready:boolean;reasons:string[]};reviewedOrigin:string|null;onBalance?:(state:SiloBalanceState)=>void;prices?:boolean}){
 const accountSigning=useSiloAccountSigning();
 // Mainnet Monero under the account policy: every wallet-engine action (prepare, commit, conflicting cancel) passes the account first.
 // Under the local-beta policy (review N1) the wallet's own encrypted pending record is the journal; when nothing vouches, the
 // required gate without a controller refuses. Test networks are never gated.
 const accountGated=zone==='xmr'&&network==='mainnet'&&paymentAuthority!=='local-beta';
 // Scopes every persisted deposit-meta read/write to this exact render's zone+network (depositMetaFor's own comment above).
 const depositScope=`${zone}:${network}`;
 const xmrActions=(active:NativeWallet)=>{const signing=accountSigning();return createXmrAccountActions({wallet:active,gate:accountGated?signing.xmr('mainnet'):null,...(accountGated?{cancelGate:signing.xmrCancel}:{})});};
 const [typedNode,setNode]=useState(configuredNode),[seed,setSeed]=useState(''),[passphrase,setPassphrase]=useState(''),[confirmPass,setConfirmPass]=useState(''),[height,setHeight]=useState('0');
 // Own Monero node (off unless SILO_OWN_NODE_ENABLED): when off this is exactly the typed or configured node, as before.
 const ownNode=useSiloOwnNode(typedNode,zone),node=ownNode.choice.uri;
 // One passphrase for both wallets (UX only, in memory, see silo-shared-passphrase.tsx).
 const shared=useSiloSharedPassphrase(),[ownPass,setOwnPass]=useState(false),autoTried=useRef(0),lockLatest=useRef<()=>Promise<void>>(async()=>{});
 // Sol (23 Oct, UX consultation Q4): the facts are stated before Create/Unlock (SiloCustodyNote) instead of a mandatory tick.
 const accepted=true;
 const {concealed}=useSiloBalanceVisibility();
 const [history,setHistory]=useState<History|null>(null);
 // Read-only copy of the local history rows for the shell's Home and Activity lists; no wallet state changes.
 useEffect(()=>{onHistory?.(history?history.rows:null);},[history,onHistory]);
 const [capabilityProblem,setCapabilityProblem]=useState<string|null>(null);useEffect(()=>{let live=true;queueMicrotask(()=>{if(live)setCapabilityProblem(siloNativeCapabilityProblem());});return()=>{live=false;};},[]);
 const connectivityEpoch=useRef(0);
 // A sync is running (automatic or manual): the card says so in plain words instead of "Not checked"; after about twenty seconds it says it can take minutes.
 const [syncing,setSyncing]=useState(false),[longSync,setLongSync]=useState(false);
 useEffect(()=>{if(!syncing)return;const timer=setTimeout(()=>setLongSync(true),20_000);return()=>clearTimeout(timer);},[syncing]);
 const [cachedAmount,setCachedAmount]=useState<string|null>(null),[cachedAt,setCachedAt]=useState<number|null>(null),sessionSecret=useRef(''),autoSyncEpoch=useRef(-1),autoSyncAt=useRef(0),syncRef=useRef<()=>unknown>(()=>undefined);
 const [online,setOnline]=useState(true),[syncError,setSyncError]=useState<string|null>(null),[lastCheckedAt,setLastCheckedAt]=useState<number|null>(null);
 useEffect(()=>{const update=()=>{setOnline(navigator.onLine);if(!navigator.onLine){connectivityEpoch.current++;setPools(null);setPaymentStatus(previous=>previous?{...previous,confirmations:null,status:'not checked'}:null);setSyncError('Offline. Reconnect, then sync to check this wallet.');setBalance(null);setSpendable(null);setHistory(null);setCoverage('not checked');}};update();window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[receive,setReceive]=useState(''),[balance,setBalance]=useState<string|null>(null),[spendable,setSpendable]=useState<string|null>(null),[coverage,setCoverage]=useState('not checked'),[saved,setSaved]=useState(false);
 const [protection,setProtection]=useState<'unreadable'|'unprotected'|null>(null),protectionRef=useRef<'unprotected'|null>(null),storedEnvelope=useRef<unknown>(null),[vaultState,setVaultState]=useState<'pending'|'ready'|'failed'>(()=>siloNativeVaultWrap()?'pending':'ready'),[migrated,setMigrated]=useState<string|null>(null),[archives,setArchives]=useState<string[]>([]),[stored,setStored]=useState(false),[verifyPassphrase,setVerifyPassphrase]=useState(''),[verifyResult,setVerifyResult]=useState<{ok:boolean;text:string}|null>(null),[archiveAcknowledged,setArchiveAcknowledged]=useState(false),[resendBlocked,setResendBlocked]=useState(false),[recovery,setRecovery]=useState(''),[showRecovery,setShowRecovery]=useState(false),[cacheOmitted,setCacheOmitted]=useState(false),[removeAcknowledged,setRemoveAcknowledged]=useState(false),[removeWord,setRemoveWord]=useState(''),[recoveryOnly,setRecoveryOnly]=useState(false),[needsBackup,setNeedsBackup]=useState(false),[exported,setExported]=useState(false),[cancelConfirmed,setCancelConfirmed]=useState(false),[quiz,setQuiz]=useState<{first:number;second:number}|null>(null),[quizAnswer,setQuizAnswer]=useState({first:'',second:''}),[offline,setOffline]=useState<Awaited<ReturnType<typeof recoverSiloOffline>>|null>(null);
 // Closed beta, Monero side (review N4): there is no server between this page and the node, so the pause and the cap are checked
 // here, with a status the page could refresh; a stale status refuses. The same check runs right before the bytes are relayed.
 const betaCheck=(xmrAtomic:bigint|null)=>{if(!beta)return null;const freshness=siloBetaFreshness(beta);if(freshness)return freshness;try{assertSiloBetaAction(beta,{kind:'payment',xmrAtomic:zone==='xmr'&&xmrAtomic!==null?xmrAtomic.toString():null});return null;}catch(failure){return failure instanceof Error?failure.message:'Refused by the beta rules.';}};
 const atomicOf=atomicOfStatic;
 const relayGuard=useRef<(review:{amount?:string})=>void>(()=>{});relayGuard.current=review=>{const refusal=betaCheck(atomicOf(review?.amount));if(refusal)throw Error(refusal);};
 const [recipient,setRecipient]=useState(''),[amount,setAmount]=useState(''),[draft,setDraft]=useState<Draft|null>(null),[confirmed,setConfirmed]=useState(false),[receipt,setReceipt]=useState(''),[receiptKind,setReceiptKind]=useState<'payment'|'cancellation'|'note'>('note'),[receiptConfirmed,setReceiptConfirmed]=useState(false);
 // A first payment to an address asks once that it was checked; later payments to it need only the Send click, which is
 // bound to this exact frozen review (Sol, 23 Oct, UX consultation Q5; owner decision). Only SHA-256 digests are kept, here,
 // scoped to this wallet's primary address (Sol, review of 3d1a834f): a convenience hint, never an authorization. Without a
 // known wallet identity every recipient counts as new. A recipient is remembered only once its payment is reconciled as
 // confirmed (Sol, review of 0f518142, R4-M1); a sent but unsettled, cancelled or failed payment leaves it new. The list is
 // same-origin storage: code running in this origin could still write it, so it never proves a payment.
 const recipientsKey='grain-silo-known-recipients-v1';
 const [knownRecipient,setKnownRecipient]=useState<boolean|null>(null),[reentry,setReentry]=useState(''),[walletKey,setWalletKey]=useState<string|null>(null);
 const recipientDigest=useCallback(async(address:string)=>{if(!walletKey)return null;const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${zone}:${network}:${walletKey}:${address}`));return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');},[zone,network,walletKey]);
 const knownRecipients=()=>{try{const list=JSON.parse(localStorage.getItem(recipientsKey)??'[]');return Array.isArray(list)?list.filter((item):item is string=>typeof item==='string'&&/^[a-f0-9]{64}$/.test(item)).slice(-200):[];}catch{return [];}};
 async function rememberRecipient(address:string){try{const digest=await recipientDigest(address),list=knownRecipients();if(digest&&!list.includes(digest))localStorage.setItem(recipientsKey,JSON.stringify([...list,digest].slice(-200)));}catch{/* the next payment to it asks again */}}
 const reviewAddress=draft?.review?.address??null;
 // A typed-again amount belongs to one frozen review only.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{setReentry('');},[draft]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- whether this frozen review's recipient was paid before
 useEffect(()=>{setKnownRecipient(null);if(!reviewAddress)return;let current=true;void recipientDigest(reviewAddress).then(digest=>{if(current)setKnownRecipient(digest!==null&&knownRecipients().includes(digest));},()=>{if(current)setKnownRecipient(false);});return()=>{current=false;};},[reviewAddress,recipientDigest]);
 const [backupStatus,setBackupStatus]=useState<ReturnType<typeof readSiloBackupStatus>|null>(null);
 const savedBackupIdentity=useRef<Awaited<ReturnType<typeof siloEncryptedBackupIdentity>>|null>(null);
 // Controls stay disabled until React has hydrated; the combined-backup registry is present only inside the full workspace.
 const hydrated=useSiloHydrated(),backupParts=useSiloBackupParts(),pendingNativeExport=useRef<{exportId:string;exported:SiloBackupExport;epoch:number}|null>(null);const [lastExport,setLastExport]=useState<SiloBackupExport|null>(null),[saveLink,setSaveLink]=useState<SiloBackupDownload|null>(null);
 const [paymentStatus,setPaymentStatus]=useState<PaymentStatus|null>(null);
 const privateRoot=useRef<HTMLElement|null>(null);
 const wallet=useRef<NativeWallet|null>(null),epoch=useRef(0),mounted=useRef(true),working=useRef(false),switched=useRef(false),releaseSession=useRef<(()=>void)|null>(null);
 const watchHolder=useRef(createPoolHolder({load:async({registry}:{registry:Map<string,unknown>})=>{const [{loadXmrBrowserSdk},{openXmrWatchOnly}]=await Promise.all([import('@/lib/silo/browser-sdk.mjs'),import('@/lib/silo/xmr-adapter.mjs')]);const ctx=watchContext.current;return createWatchPool({registry,open:async(watchKeys:any)=>openXmrWatchOnly({sdk:await loadXmrBrowserSdk(ctx.ready),node:ctx.node,network:ctx.network,release:ctx.release,...watchKeys})});}}));
 const watchContext=useRef<any>({});
 watchContext.current={ready:release.ready,node,network,release};
 const sessionObservers=useRef({onIdentity,onXmrSession,onConversionBridge,onAtomicBridge});useEffect(()=>{sessionObservers.current={onIdentity,onXmrSession,onConversionBridge,onAtomicBridge};},[onIdentity,onXmrSession,onConversionBridge,onAtomicBridge]);
 const conversionJournal=useRef<Awaited<ReturnType<typeof createSiloConversionRecovery>>|null>(null);
 const conversionPolicy=useRef({ready:release.ready,reviewedOrigin});useLayoutEffect(()=>{conversionPolicy.current={ready:release.ready,reviewedOrigin};},[release.ready,reviewedOrigin]);
 // The silos are offered to the screens only while this wallet is open and may write (never on a read-only recovery copy).
 const shelfSave=useRef(saveShelf),shelfOpen=zone==='xmr'&&Boolean(receive)&&saved&&!recoveryOnly;useEffect(()=>{shelfSave.current=saveShelf;});
 useEffect(()=>{if(!shelfOpen)return;publishShelf({shelf:shelf.current,saving:false,failed:false,save:next=>shelfSave.current(next)});return()=>publishShelf(null);},[shelfOpen]);
 // A running swap changes what a backup file has to hold: its last change is told to "If I lose this phone" while this wallet is open.
 const tellSwaps=()=>publishSwapChange(conversionJournal.current?.atomicChangedAt(siloSwapRunning)??0);
 useEffect(()=>{if(!shelfOpen)return;publishSwapChange(conversionJournal.current?.atomicChangedAt(siloSwapRunning)??0);return()=>publishSwapChange(null);},[shelfOpen]);
 const conversionSave=useRef(save);useEffect(()=>{conversionSave.current=save;});
 const [pools,setPools]=useState<PoolBalances|null>(null);
 useEffect(()=>{onBalance?.({amount:receive&&!recoveryOnly&&!error?balance:null,spendable:receive&&!recoveryOnly&&!error?spendable:null,coverage:error||syncError?'not checked':busy?'working':coverage,opened:Boolean(receive)&&!recoveryOnly,syncError:receive?syncError:null,lastCheckedAt,cachedAmount:receive&&!recoveryOnly&&!error?cachedAmount:null,cachedAt,needsBackup:Boolean(receive)&&!recoveryOnly&&needsBackup});},[balance,spendable,coverage,receive,recoveryOnly,error,busy,syncError,lastCheckedAt,cachedAmount,cachedAt,needsBackup,onBalance]);
 const disclosure=siloDisclosure(zone),asset=zone==='xmr'?'XMR':'ZEC',decimals=zone==='xmr'?12:8;
 const draftRef=useRef<Draft|null>(null);useEffect(()=>{draftRef.current=draft;},[draft]);
 const syncLatest=useRef<()=>Promise<void>>(async()=>{}),syncOutcome=useRef<'updated'|'failed'|'skipped'>('skipped');
 useEffect(()=>{syncLatest.current=()=>sync(false);});
 // Activity's Refresh runs the same sync as the 30-second refresh below (nothing new is sent).
 useEffect(()=>{registerRefresh?.(async()=>{if(!wallet.current||working.current)return 'skipped' as const;if(!navigator.onLine)return 'failed' as const;await syncLatest.current();return syncOutcome.current;});return()=>registerRefresh?.(null);},[registerRefresh]);
 const [requestsWatching,setRequestsWatching]=useState(false);
 const awaitingConfirmations=(Boolean(draft?.attempted)&&!draft?.failed)||requestsWatching;
 useEffect(()=>{
  if(zone!=='xmr'||!awaitingConfirmations||!receive||recoveryOnly)return;
  const timer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)void syncLatest.current();},30000);
  return()=>clearInterval(timer);
 },[zone,awaitingConfirmations,receive,recoveryOnly]);
 const permitted=network!=='mainnet'||release.ready;
 // A new mainnet wallet shows no receive address until its recovery is proven outside this browser: an exported file that
 // opens and holds this wallet, or two words of the recovery phrase typed back. Verifying the browser's own copy does not count.
 const recoveryProven=useRef(false);
 function markBackup(done:boolean){recoveryProven.current=done;try{const identity=savedBackupIdentity.current;if(!identity)throw Error();if(done)recordSiloRecoveryProof(localStorage,identity,{recoveryProven:true});else clearSiloRecoveryProof(localStorage,{zone,network});}catch{/* A genuine proof applies only to this session if persistence fails; reopening requires a matching positive record. */}setNeedsBackup(!done&&network==='mainnet');}
 useEffect(()=>{mounted.current=true;const version=epoch;return()=>{mounted.current=false;version.current++;try{draftRef.current?.cancel();}catch{/* Preserve encrypted pending journal. */}const active=wallet.current;wallet.current=null;sessionObservers.current.onIdentity?.(null);sessionObservers.current.onXmrSession?.(null);sessionObservers.current.onConversionBridge?.(null);sessionObservers.current.onAtomicBridge?.(null);void watchHolder.current.dispose();conversionJournal.current?.close();conversionJournal.current=null;void active?.close().catch(()=>{});releaseSession.current?.();releaseSession.current=null;};},[]);
 useEffect(()=>bindSiloIdleLock({root:privateRoot.current,isActive:()=>Boolean(wallet.current)||working.current,lock:()=>{epoch.current++;try{draftRef.current?.cancel();}catch{/* Preserve encrypted pending journal. */}const active=wallet.current;wallet.current=null;sessionObservers.current.onIdentity?.(null);sessionObservers.current.onXmrSession?.(null);sessionObservers.current.onConversionBridge?.(null);sessionObservers.current.onAtomicBridge?.(null);void watchHolder.current.dispose();conversionJournal.current?.close();conversionJournal.current=null;void active?.close().catch(()=>{});releaseSession.current?.();releaseSession.current=null;location.reload();}}),[]);
 useEffect(()=>{
  const active=wallet.current,journal=conversionJournal.current,operation=epoch.current;
  if(zone!=='xmr'||network!=='mainnet'||!active||!journal||!receive||!saved||recoveryOnly){onConversionBridge?.(null);return;}
  const current=()=>mounted.current&&operation===epoch.current&&wallet.current===active&&conversionJournal.current===journal;
  const reviewed=()=>conversionPolicy.current.ready&&siloPageOrigin()===conversionPolicy.current.reviewedOrigin;
  const allowed=()=>current()&&reviewed()&&recoveryProven.current&&!working.current;
  onConversionBridge?.({network:'mainnet',available:release.ready&&!needsBackup,receiveAddress:needsBackup?null:receive,recoveryHandles:journal.handles(),
   persistRecoveryHandle:async handle=>{if(!allowed())throw Error('Conversion recovery is held.');working.current=true;setBusy(true);try{await journal.remember(handle);if(!current()||!reviewed()||!recoveryProven.current)throw Error('Wallet state changed.');await conversionSave.current(active,operation);if(!current()||!reviewed()||!recoveryProven.current)throw Error('Wallet state changed.');}finally{if(current()){working.current=false;setBusy(false);}}},
   retireRecoveryHandle:async handle=>{if(!allowed())throw Error('Conversion recovery is held.');working.current=true;setBusy(true);try{await journal.retire(handle);if(!current()||!reviewed()||!recoveryProven.current)throw Error('Wallet state changed.');await conversionSave.current(active,operation);}finally{if(current()){working.current=false;setBusy(false);}}},
   // Stages the exact bound address/amount as an ordinary payment review in this same wallet: the review, consent-typing,
   // beta cap check and send button below are the SAME ones an ordinary send uses -- nothing new is signed or relayed here,
   // and nothing is broadcast until the user explicitly reviews and sends it there. Verification that the signed payment
   // matches this binding is the wallet's own pre-signing destination/amount check (same trust boundary as any ordinary
   // XMR payment); the signed transaction is relayed directly from this browser to the configured Monero node, never
   // through Silo's own server -- Silo's server never sees this transaction, its amount or its destination.
   prepareDeposit:async request=>{
    if(!allowed())throw Error('Conversion deposit review is held.');
    if(request.asset!=='xmr'||request.network!=='mainnet')throw Error('Unsupported deposit asset or network for this wallet.');
    if(!Number.isSafeInteger(request.expiresAt)||request.expiresAt<=Date.now())throw Error('This deposit order has expired.');
    if(draft)throw Error('A payment review is already open in your Monero wallet. Finish or cancel it before starting a deposit review.');
    // The wallet engine's own prepare() takes only {address, amount} -- there is no parameter anywhere in this
    // codebase for attaching a Monero payment id / integrated-address identifier to an outgoing transaction
    // (confirmed by reading the NativeWallet interface itself, not assumed). If ChangeNOW's order requires one
    // (a non-empty payinExtraId/depositMemo), sending without it risks the deposit not being correctly attributed
    // by ChangeNOW -- refuse explicitly before any signing, rather than silently omitting it (owner, 29 Oct 2026).
    // Opus's review, 29 Oct 2026: a truthiness check (`if(request.memo)`) treats any non-string falsy value
    // (null, undefined -- e.g. if the server response were ever malformed) the same as "confirmed no memo
    // required", silently passing through exactly the case this check exists to catch. typeof is explicit.
    if(typeof request.memo!=='string')throw Error('This deposit\'s payment-identifier field could not be read. Nothing was prepared; check the conversion order before retrying.');
    if(request.memo.length>0)throw Error(`This deposit requires a payment identifier ("${request.memo}") that this Monero wallet cannot attach to the transaction. Do not send manually either -- contact support with order ${request.orderId} before funding it.`);
    const decimalAmount=siloUnits(request.amountAtomic,12);
    setRecipient(request.address);setAmount(decimalAmount);
    await prepareWith(request.address,decimalAmount,{orderId:request.orderId,expiresAt:request.expiresAt});
   },
   prepareReceiveAddress:async()=>{if(!allowed())return null;working.current=true;setBusy(true);try{return await siloPrepareExchangeAddress(active,()=>conversionSave.current(active,operation),()=>current()&&reviewed()&&recoveryProven.current);}finally{if(current()){working.current=false;setBusy(false);}}},
   // Local-only receipt check (owner, 29 Oct): distinguishes ChangeNOW's own claimed payout (unverified, provider-
   // reported) from this wallet's own confirmation that the exact bound amount actually arrived at the exact
   // subaddress this order was given. Uses the wallet's already-open, already-synced session (incomingOf, built
   // for exactly this) -- no private key or view key ever leaves this browser, and nothing is sent to Silo's
   // server. A transaction the wallet does not yet know about (too soon after broadcast) returns false, not an
   // error: the caller should offer to try again after a sync, not treat it as a final negative.
   incomingStatus:(txid,expect)=>allowed()&&typeof active.incomingStatus==='function'?active.incomingStatus(txid,expect):Promise.resolve({found:false,confirmations:null,spendable:false}),
   verifyIncomingPayment:async request=>{
    if(!allowed()||typeof active.incomingOf!=='function')return false;
    const result=await active.incomingOf(request.txid);
    if(!result||result.failed||result.confirmed!==true)return false;
    let total=0n;for(const transfer of result.transfers)if(transfer.address===request.address){try{total+=BigInt(transfer.amount);}catch{return false;}}
    try{return total>=BigInt(request.minimumAtomic);}catch{return false;}
   },
  });
 },[receive,saved,recoveryOnly,needsBackup,busy,zone,network,release.ready,reviewedOrigin,onConversionBridge]);
 // No-bridge XMR to SOL swap (beta): the swap records live in the SAME encrypted journal as the conversion handles (so they travel with this
 // wallet's backup), and the XMR payment into the swap's joint address is staged as an ordinary review here -- the review, the beta cap
 // check and the send button are the wallet's own, nothing is signed or relayed without the user's explicit send. Stagenet is allowed so the
 // test profile can run it; on mainnet the same reviewed-origin and recovery-proof gates as the conversion bridge apply.
 useEffect(()=>{
  const active=wallet.current,journal=conversionJournal.current,operation=epoch.current;
  // Recovery (atomicRecovery): when the server switches are off or the beta is paused the bridge still exists, so a swap already started can finish
  // (records, scan, sweep, lock status). Only NEW funding is refused below; nothing else in the bridge starts a swap.
  if(!(atomicEnabled||atomicRecovery)||zone!=='xmr'||!active||!journal||!receive||!saved||recoveryOnly){onAtomicBridge?.(null);return;}
  const current=()=>mounted.current&&operation===epoch.current&&wallet.current===active&&conversionJournal.current===journal;
  const reviewed=()=>network!=='mainnet'||(conversionPolicy.current.ready&&siloPageOrigin()===conversionPolicy.current.reviewedOrigin&&recoveryProven.current);
  const allowed=()=>current()&&reviewed()&&!working.current;
  const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
  // A sync, an export or a payment holds the wallet for seconds (minutes on a first mainnet sync, and every 30 s while a payment
  // confirms). A swap record must not be dropped because it arrived during one of them: wait for the wallet, bounded, then save.
  const settled=async()=>{for(let waited=0;working.current&&waited<SILO_ATOMIC_WALLET_WAIT_MS;waited+=100)await wait(100);return allowed();};
  onAtomicBridge?.({network:network==='mainnet'?'mainnet':'stagenet',sessionKey:operation,available:network==='mainnet'?release.ready&&!needsBackup:!needsBackup,
   records:()=>current()?journal.atomicRecords():[],
   saveRecord:async record=>{if(!await settled())throw Error('The wallet is busy or locked. Try again in a moment.');working.current=true;setBusy(true);try{await journal.saveAtomic(record);if(current())tellSwaps();if(!current()||!reviewed())throw Error('Wallet state changed.');await conversionSave.current(active,operation);if(!current()||!reviewed())throw Error('Wallet state changed.');}finally{if(current()){working.current=false;setBusy(false);}}},
   lockStatus:async query=>{if(!current()||typeof (active as unknown as {lockStatus?:unknown}).lockStatus!=='function')return {found:false,txid:null,confirmations:null,height:null};return (active as unknown as {lockStatus:(q:{address:string;amountAtomic:string})=>Promise<{found:boolean;txid:string|null;confirmations:number|null;height:number|null}>}).lockStatus(query);},
   daemonHeight:async()=>current()?(active as unknown as {daemonHeight?:()=>Promise<number|null>}).daemonHeight?.()??null:null,
   prepareLock:async request=>{
    if(!atomicEnabled)throw Error('New swaps are paused. Swaps already started keep running.');
    if(!await settled())throw Error('The Monero wallet is busy. Try again in a moment.');
    if(draft)throw Error('A payment review is already open in your Monero wallet. Finish or cancel it first.');
    if(!/^\d{1,19}$/.test(request.amountAtomic))throw Error('Invalid swap amount.');
    if(!/^[a-f0-9]{64}$/.test(request.swapId)||!Number.isSafeInteger(request.expiresAt)||request.expiresAt<=Date.now())throw Error('This swap can no longer be funded.');
    const decimalAmount=siloUnits(request.amountAtomic,12);
    setRecipient(request.address);setAmount(decimalAmount);
    // Bound to this swap and its funding deadline through the same deposit-meta binding conversions use;
    // submit() re-checks both at the moment of sending (H6).
    // The wallet's own refusal or failure (with its reason) reaches the swap panel, instead of a generic "could not be prepared".
    const problem=await prepareWith(request.address,decimalAmount,{orderId:`atomic:${request.swapId}`,expiresAt:request.expiresAt},true);
    if(problem)throw Error(problem);
    for(let i=0;i<20;i++){if(draftRef.current?.review?.address===request.address)return;await wait(100);}
    throw Error('The Monero payment review could not be prepared. Check the Monero wallet for the reason.');
   },
   // SOL -> XMR (threat model U2): the user's own view-only scan of the shared swap address. Nothing can be sent from it.
   watchJoint:async keys=>{
    if(!current()||!reviewed())throw Error('The swap check is held.');
    // One view-only wallet per swap address, synced incrementally (lib/silo/xmr-watch-pool.mjs). The pool is created once (single flight) and the
    // wallet state is re-checked after every await, so a lock or unmount during the load can never install a pool or start a scan.
    const pool=await watchHolder.current.get(()=>current()&&reviewed());
    if(!current()||!reviewed())throw Error('The swap check is held.');
    return pool.scan(keys);
   },
   cancelScan:async keys=>{await watchHolder.current.current()?.cancel(keys);},
   releaseScan:async keys=>{await watchHolder.current.current()?.release(keys);},
   sweepRecovery:async keys=>{
    if(!current()||!reviewed())throw Error('Recovery is held.');
    const [{loadXmrBrowserSdk},{openXmrFromKeys}]=await Promise.all([import('@/lib/silo/browser-sdk.mjs'),import('@/lib/silo/xmr-adapter.mjs')]);
    const sdk=await loadXmrBrowserSdk(release.ready);
    const recovery=await openXmrFromKeys({sdk,node,network,release,...keys});
    try{await recovery.sync();const found=await recovery.balance();if(BigInt(found.unlocked)===0n)return [];const own=await active.receive();if(!current())throw Error('Wallet state changed.');return await recovery.sweepUnlocked(own);}
    finally{await recovery.close().catch(()=>{});}
   },
  });
 },[receive,saved,recoveryOnly,needsBackup,busy,zone,network,release.ready,reviewedOrigin,onAtomicBridge,atomicEnabled,atomicRecovery,draft]);
 // Archived pre-migration backups stay in this browser until deleted on their own; list them whenever no wallet is open.
 // With a wallet stored, the field asks for its existing passphrase: as 'new-password' iOS Safari offers a newly generated one.
 useEffect(()=>{if(receive)return;let live=true;void siloStore().then(async store=>{try{
  // Phone apps (device keystore): occupancy without any passphrase decryption; an unreadable copy can still be removed, an unprotected one opens recovery-only.
  // Metadata and one small native check only (never the whole wallet file): a large Monero wallet is classified at once.
  const native=store as {occupancy?:(zone:string,network:string)=>Promise<'empty'|'stored'|'unwrapped'|'unreadable'>;archiveKeys?:(zone:string,network:string)=>Promise<string[]>};
  if(native.occupancy&&native.archiveKeys){const [keys,state]=await Promise.all([native.archiveKeys.call(store,zone,network),native.occupancy.call(store,zone,network)]);if(live){setArchives(keys);setStored(state!=='empty');setProtection(state==='unreadable'?'unreadable':null);setVaultState('ready');}return;}
  const [list,current]=await Promise.all([store.archives(zone,network),store.read(zone,network)]);if(live){setArchives(list.map(row=>row.key));setStored(Boolean(current));}}finally{store.close();}}).catch(()=>{if(live&&siloNativeVaultWrap())setVaultState('failed');});return()=>{live=false;};},[zone,network,receive,receipt]);
 // Combined backup: while this Monero wallet is open, the workspace can ask for its sealed envelope (for an export started from
 // the Solana zone). The envelope is produced by the same save() as this zone's own export, one operation at a time.
 const envelopeForCombined=useRef<()=>Promise<unknown>>(async()=>{throw Error('Wallet locked.');});
 envelopeForCombined.current=async()=>{const active=wallet.current;if(!active)throw Error('Wallet locked.');
  // Another operation (this zone's own export, a sync, a payment) may hold the wallet: wait for it, bounded, rather than fail.
  for(let waited=0;working.current&&waited<60000;waited+=100)await new Promise(resolve=>setTimeout(resolve,100));
  if(working.current)throw Error('The Monero wallet is busy; try the export again.');
  working.current=true;try{return await exportEnvelope(active);}finally{working.current=false;}};
 // The one source of a backup part, for this zone's own export and for a combined export started from another wallet. Recovery-only
 // (an older copy this phone could not protect): the intact stored envelope exactly as it is, writing nothing; otherwise a fresh save.
 function exportEnvelope(active:NativeWallet,operation=epoch.current):Promise<unknown>{return protectionRef.current==='unprotected'&&storedEnvelope.current?Promise.resolve(structuredClone(storedEnvelope.current)):save(active,operation);}
 const registerBackupPart=backupParts?.register,announcePresence=backupParts?.announce;
 useEffect(()=>{if(!registerBackupPart||zone!=='xmr'||!receive)return;return registerBackupPart('xmr',{network,envelope:()=>envelopeForCombined.current(),
  // One-passphrase switch: the original envelope goes to the local store's own archive (kept until the person deletes it), then the new one replaces it. Rollback writes the original back.
  replace:async(incoming,context)=>{
   const {original,rollback}=context;
   const active=wallet.current;if(!active)throw Error('Wallet locked.');
   // Serialized against every mutation: the wallet is held exclusive (`working`) for the whole replacement, so no payment, swap record, receive change or sync can
   // save in between. After a successful forward replacement it STAYS exclusive until the wallet locks: nothing may save over the new envelope with the old passphrase.
   const mine=!working.current;if(!mine&&!(rollback&&switched.current))throw Error('The Monero wallet is busy; try again in a moment.');
   if(mine)working.current=true;
   let wrote=false;
   try{
    const next=incoming as {zone:string;network:string;ciphertext:string},old=original as {zone:string;network:string;ciphertext:string};
    if(next?.zone!=='xmr'||next.network!==network)throw Error('Unsupported wallet backup.');
    if(!context.partDigest||await siloPartDigest(next)!==context.partDigest)throw Error('This is not the part that was checked. Nothing was changed.');
    // The recovery state must be the one the backup was prepared from: a payment, swap or receive record saved since would be overwritten by the older snapshot.
    if(!rollback){const live=await siloXmrRecoveryDigest(await walletBackup(active));if(!context.recoveryDigest||live!==context.recoveryDigest)throw Error('The Monero wallet changed since the backup was prepared (a payment, swap or receive record was saved). Nothing was changed. Prepare again.');}
    const store=await siloStore();
    try{
     // Ownership: a put-back restores the original only over a copy that is still exactly the part this switch wrote; anything else (a newer save) is left alone.
     if(rollback&&(!context.writtenDigest||!(await store.read('xmr',network))||await siloPartDigest(await store.read('xmr',network))!==context.writtenDigest))throw Error('The stored copy is no longer the one this switch wrote; it was left as it is.');
     if(!rollback)await store.archive('xmr',old,'one-passphrase');
     context.written?.();await store.write('xmr',next);wrote=true;
     if(JSON.stringify(await store.read('xmr',network))!==JSON.stringify(next))throw Error('The replaced copy did not read back.');
    }finally{store.close();}
    switched.current=!rollback;
   }finally{if(rollback||!wrote)working.current=false;}
  }});},[registerBackupPart,zone,network,receive]);
 // Whether a Monero wallet exists in this browser at all, so a combined export that leaves it out can say so (D2).
 useEffect(()=>{if(!announcePresence||zone!=='xmr')return;announcePresence('xmr',receive?'open':stored?'locked':'none');},[announcePresence,zone,receive,stored]);
 async function lock(){sessionSecret.current='';setCachedAmount(null);setCachedAt(null);shared.clear('xmr');setOwnPass(false);epoch.current++;setWalletKey(null);releaseSession.current?.();releaseSession.current=null;working.current=false;switched.current=false;const active=wallet.current;wallet.current=null;onIdentity?.(null);onXmrSession?.(null);onConversionBridge?.(null);onAtomicBridge?.(null);void watchHolder.current.dispose();conversionJournal.current?.close();conversionJournal.current=null;shelf.current=shelfKept.current=emptyShelf();try{draft?.cancel();}catch{/* Pending review remains in encrypted backup. */}setDraft(null);setPaymentStatus(null);setConfirmed(false);setSeed('');setPassphrase('');setReceive('');setBalance(null);setHistory(null);setSpendable(null);setPools(null);setLastCheckedAt(null);setSyncError(null);setSaved(false);working.current=false;setBusy(false);setReceipt('');setReceiptConfirmed(false);setRecovery('');setShowRecovery(false);setNeedsBackup(false);recoveryProven.current=false;setExported(false);setQuiz(null);setQuizAnswer({first:'',second:''});setVerifyPassphrase('');setVerifyResult(null);setMigrated(null);setResendBlocked(false);if(active){void active.close().catch(()=>{});location.reload();}}
 async function backupMetadata(envelope:unknown,operation:number,event?:'export-initiated'|'verified-local',known?:Awaited<ReturnType<typeof siloEncryptedBackupIdentity>>|null){try{const identity=known??await siloEncryptedBackupIdentity(envelope,{zone,network});if(operation!==epoch.current||!mounted.current)return;if(event){recordSiloBackupEvent(localStorage,identity,event,{successfulCheck:event==='verified-local'});const current=savedBackupIdentity.current;setBackupStatus(current?readSiloBackupStatus(localStorage,current):null);}else{savedBackupIdentity.current=identity;setBackupStatus(readSiloBackupStatus(localStorage,identity));}}catch{if(operation===epoch.current&&mounted.current){savedBackupIdentity.current=null;setBackupStatus(null);}}}
 /* Silos with a name (iPhone app, idea 6 light) are a note inside this wallet's own sealed data, next to the conversion journal: the engine, the addresses and the
    payments never see them, and a wallet without silos keeps exactly the shape it had. */
 const shelf=useRef(emptyShelf()),shelfKept=useRef(shelf.current),shelfTicket=useRef(0);
 async function walletBackup(active:NativeWallet){const journal=conversionJournal.current;const payload=await active.backup();if(zone!=='xmr')return payload;const silos=sealedShelf(shelf.current),extra={...(journal?{conversionRecovery:await journal.backup()}:{}),...(silos===undefined?{}:{silos})};return Object.keys(extra).length?{...(payload as Record<string,unknown>),...extra}:payload;}
 /** Keeps a change to the silos. The wallet may be busy (a first sync takes minutes): the change waits for it and is on screen as "saving" until it is written.
  * A lock before that drops it, and a write that fails puts the last saved silos back. */
 async function saveShelf(next:SiloShelf):Promise<boolean>{
  const active=wallet.current,operation=epoch.current;if(!active||zone!=='xmr')return false;const ticket=++shelfTicket.current,current=()=>mounted.current&&operation===epoch.current&&wallet.current===active;
  const show=(saving:boolean,failed=false)=>publishShelf({shelf:shelf.current,saving,failed,save:value=>shelfSave.current(value)});shelf.current=next;show(true);
  while(working.current){await new Promise(resolve=>setTimeout(resolve,150));if(!current())return false;}
  if(ticket!==shelfTicket.current)return true;// a later change carries this one
  working.current=true;setBusy(true);let ok=false;
  try{const writing=shelf.current;await save(active,operation);if(!current())return false;shelfKept.current=writing;ok=true;}
  catch{if(current()&&ticket===shelfTicket.current)shelf.current=shelfKept.current;}
  finally{if(current()){working.current=false;setBusy(false);const last=ticket===shelfTicket.current;show(!last,last&&!ok);}}
  return ok;
 }
 async function save(active:NativeWallet,operation=epoch.current,secret=sessionSecret.current||passphrase){const backup=boundedSiloBackup(zone,await walletBackup(active)) as {cacheOmitted?:boolean};const envelope=await sealSilo(zone,network,backup,secret);if(operation!==epoch.current||!mounted.current)throw Error('Wallet locked.');
  // The proof that this wallet's recovery was verified is keyed to the exact stored envelope. Its fingerprint (a hash of tens of MB
  // for a synced mainnet wallet) is computed BEFORE the write and recorded right after it: hashing after the write left a window in
  // which a reload reopened the new envelope without a proof, so the wallet (and a no-bridge swap in progress) came back held.
  const identity=await siloEncryptedBackupIdentity(envelope,{zone,network}).catch(()=>null);if(operation!==epoch.current||!mounted.current)throw Error('Wallet locked.');
  const store=await siloStore();try{if(operation!==epoch.current||!mounted.current)throw Error('Wallet locked.');await store.write(zone,envelope);}finally{store.close();}
  if(network==='mainnet'&&recoveryProven.current&&identity&&operation===epoch.current&&mounted.current){try{recordSiloRecoveryProof(localStorage,identity,{recoveryProven:true});}catch{/* Reopening an unrecorded encrypted version keeps the receive gate held. */}}
  if(operation===epoch.current&&mounted.current){setSaved(true);setCacheOmitted(backup.cacheOmitted===true);}await backupMetadata(envelope,operation,undefined,identity);return envelope;}
 const sharedValue=zone==='xmr'?shared.get():'',usingShared=Boolean(sharedValue)&&!stored&&!ownPass,effective=usingShared?sharedValue:passphrase;
 // Unlocking the other wallet shares its passphrase: try it here once per share, silently. A refusal shows this wallet's own field and never retries or touches the other wallet.
 useEffect(()=>{if(zone!=='xmr'||!shared.active||!stored||!permitted||!accepted||busy||working.current||wallet.current||receive||recoveryOnly||!hydrated)return;const value=shared.get();if(!value||autoTried.current===shared.version)return;if(network==='mainnet'&&siloPageOrigin()!==reviewedOrigin)return;if(!shared.unlock.canOpen('xmr')||!shared.unlock.started('xmr'))return;autoTried.current=shared.version;void load(true,undefined,value).finally(()=>shared.unlock.settle('xmr'));});
 // One unlock: when ANY wallet locks, this one disposes its session and cancels its own pending operations (lock() bumps the epoch every stage of load() checks).
 useEffect(()=>{if(zone!=='xmr'||!shared.active)return;return shared.unlock.registerDispose('xmr',()=>{void lockLatest.current();});},[zone,shared.active,shared.unlock.registerDispose]);
 // One unlock: whether a Monero wallet exists in this browser (or is open), so the locked screen can show its status.
 useEffect(()=>{lockLatest.current=lock;});
 // eslint-disable-next-line react-hooks/exhaustive-deps -- setPresent is idempotent and only reads the controller
 useEffect(()=>{if(zone!=='xmr'||!shared.active)return;shared.unlock.setPresent('xmr',stored===true||Boolean(receive));},[zone,shared.active,stored,receive]);
 async function load(restore:boolean,imported?:unknown,auto?:string,typed?:string){
  const generationAtStart=shared.generation();siloOpenMark('click',zone);
  if(!accepted||!permitted||busy||working.current)return;
  const unavailable=siloNativeCapabilityProblem();if(unavailable){setCapabilityProblem(unavailable);setError(unavailable);return;}
  if(network==='mainnet'&&siloPageOrigin()!==reviewedOrigin){setError('This is not the reviewed wallet origin.');return;}
  const secret=auto??typed??effective,viaShared=auto!==undefined||(typed===undefined&&usingShared);autoTried.current=shared.version;
  if(secret.length<12){setError('Choose a local passphrase of at least 12 characters.');return;}
  // A new wallet is sealed with this passphrase: it must be typed twice, so a mistyped or browser-generated one cannot seal it unnoticed.
  // The iPhone app's first screens ask twice themselves and hand it over typed (lib/silo/first-run.mjs).
  if(!restore&&!stored&&!viaShared&&typed===undefined&&confirmPass!==secret){setError('The two passphrases do not match.');return;}
  const weak=!restore&&!stored?siloPassphraseProblem(secret):null;if(weak){setError(`This passphrase is too easy to guess for an encrypted backup. ${weak}`);return;}
  // A mainnet seed restore from height 0 scans the whole chain for hours in this tab; ask for the wallet's birthday instead.
  if(network==='mainnet'&&!restore&&seed.trim()&&!(Number(height)>0)){setError('Enter the wallet restore height (the block height when this wallet was created, or one a little earlier). Restoring from height 0 would scan the whole Monero chain for hours.');return;}
  const operation=++epoch.current,fresh=!restore&&!imported&&!seed.trim();if(viaShared)setPassphrase(secret);working.current=true;setBusy(true);setError('');setReceipt('');setReceiptConfirmed(false);
  let opened:NativeWallet|null=null,stage:keyof typeof stageMessages='session',backupShape='';
  try{
   const permission=await probeSiloNativeStorage();if(operation!==epoch.current||!mounted.current)return;if(!permission.available){setCapabilityProblem(permission.reason);setError(permission.reason??'Local storage could not be checked. Wallet opening remains held.');return;}setCapabilityProblem(null);
   const session=await acquireSiloSession(zone,network);stage='storage';siloOpenMark('session',zone);
   if(operation!==epoch.current||!mounted.current){session();return;}releaseSession.current=session;
   let cache:Record<string,unknown>|null=null;
   // Creating, seed-restoring or importing writes this browser's single slot for the network. A different stored wallet is never replaced.
   if(!restore||imported){const store=await siloStore();try{assertSiloSlotAvailable(await store.read(zone,network),{restore,imported});}finally{store.close();}}
   let original:unknown=null;
   if(restore){siloOpenMark('storage-read',zone);const store=await siloStore();try{const envelope=imported??await store.read(zone,network);siloOpenMark('storage-done',zone);if(!envelope)throw Error('No encrypted backup.');if(!imported){const kept=(store as {protection?:string|null}).protection==='unprotected';protectionRef.current=kept?'unprotected':null;storedEnvelope.current=kept?envelope:null;setProtection(kept?'unprotected':null);}const meta=envelope as {zone?:string;network?:string};if(meta.zone!==zone||meta.network!==network)throw Error('Backup network mismatch.');stage='decrypt';backupShape=describeSiloEnvelope(envelope);cache=await openSilo(envelope,secret);stage='backup';original=envelope;}finally{store.close();}}
   const restoreHeight=cache?.height??Number(height);if(!Number.isSafeInteger(restoreHeight)||Number(restoreHeight)<0)throw Error('Invalid restore height.');
   stage='engine';siloOpenMark('engine-import',zone);
   if(zone==='xmr'){
    const [{loadXmrBrowserSdk},{openXmrResearch}]=await Promise.all([import('@/lib/silo/browser-sdk.mjs'),import('@/lib/silo/xmr-adapter.mjs')]);
    stage='engine';const sdk=await loadXmrBrowserSdk(release.ready);stage='wallet';siloOpenMark('engine-ready',zone);
    opened=await openXmrResearch({sdk,node,seed:restore?null:seed.trim()||null,height:Number(restoreHeight),cache,network,release,relayGuard:(review:{amount?:string})=>relayGuard.current(review)}) as NativeWallet;
   }else{
    const [{loadZecBrowserSdk},{openZecResearch}]=await Promise.all([import('@/lib/silo/zec-browser-sdk.mjs'),import('@/lib/silo/zec-adapter.mjs')]);
    stage='engine';const sdk=await loadZecBrowserSdk(release.ready);stage='wallet';
    opened=await openZecResearch({sdk,node,seed:restore?null:seed.trim()||null,height:Number(restoreHeight),cache,network,release}) as NativeWallet;
   }
   if(!mounted.current||operation!==epoch.current){await opened.close();return;}
   // A ZEC consensus mismatch opens only for recovery: no address, sync or payment.
   const recoveryMode=(opened as {engine?:{outdated?:boolean}}).engine?.outdated===true;siloOpenMark('receive',zone);const address=recoveryMode?'':await opened.receive();siloOpenMark('received',zone);if(!mounted.current||operation!==epoch.current){await opened.close();return;}
   stage='save';
   // A wallet moved from the previous ZEC engine: its original encrypted backup is archived unchanged before anything is written.
   const migratedFrom=(opened as {migratedFrom?:string|null}).migratedFrom??null;
   if(migratedFrom){const store=await siloStore();try{await store.archive(zone,original as {ciphertext:string;zone:string;network:string},migratedFrom);}finally{store.close();}}
   if(operation!==epoch.current||!mounted.current){await opened.close();return;}
   recoveryProven.current=false;if(network==='mainnet'&&original&&!fresh){try{const identity=await siloEncryptedBackupIdentity(original,{zone,network});if(operation!==epoch.current||!mounted.current){await opened.close();return;}recoveryProven.current=readSiloRecoveryProof(localStorage,identity);}catch{/* Missing or unreadable positive proof remains held. */}}
   // A wallet restored from a backup FILE with its passphrase has just proven that this very file opens and holds this wallet: count that as the
   // verification for this browser when the file matches the opened wallet exactly (same phrase, account, birthday, receive state, conversion
   // recovery, pending payment). A wallet created here, restored from words, or whose file does not match stays held until export and verify.
   let restoreProof=false;
   if(network==='mainnet'&&zone==='xmr'&&restore&&imported!==undefined&&!recoveryMode&&!recoveryProven.current){try{const fileResult=await verifySiloBackup(imported,secret,{zone,network,current:{...(await opened.backup() as Record<string,unknown>),conversionRecovery:cache?.conversionRecovery} as {seed?:string;height?:number;pending?:unknown}});restoreProof=siloBackupProvesRecovery(fileResult,fileResult.sameReceiveState===true);}catch{restoreProof=false;}if(restoreProof)recoveryProven.current=true;}
   if(operation!==epoch.current||!mounted.current){await opened.close();return;}
   if(zone==='xmr'&&(network==='mainnet'||atomicEnabled||atomicRecovery)){const journal=await createSiloConversionRecovery({passphrase:secret,snapshot:cache?.conversionRecovery??null});if(operation!==epoch.current||!mounted.current){journal.close();await opened.close();return;}conversionJournal.current=journal;}
   if(zone==='xmr')shelf.current=shelfKept.current=readShelf(cache?.silos);
   trackReceiveIssuance(opened as unknown as Record<string,unknown>,()=>{issuedCount.current++;},address);
   // Authority check immediately before the session is published: a lock since this attempt started, or a rejected attempt token, discards it.
   if(zone==='xmr'&&(shared.generation()!==generationAtStart||(auto!==undefined&&!shared.unlock.report('xmr','open')))){await opened.close();return;}
   // Recovery-only (an older copy this phone could not protect): nothing is written to that store and no reader session is published.
   wallet.current=opened;siloOpenMark('save',zone);if(protectionRef.current!=='unprotected'){const sealed=await save(opened,operation,secret);if(!restore&&!stored&&sealed!==undefined){/* Read-back: a brand-new wallet is only kept if the stored envelope opens with the passphrase just typed. */let proven=false;try{const store=await siloStore();try{const back=await store.read(zone,network);proven=Boolean(back)&&Boolean(await openSilo(back,secret));}finally{store.close();}}catch{proven=false;}if(!proven){try{const store=await siloStore();try{await store.remove(zone,network);}finally{store.close();}}catch{/* reported below */}throw Error('silo-create-verify');}}}siloOpenMark('saved',zone);if(restoreProof&&operation===epoch.current&&mounted.current)markBackup(true);if(operation===epoch.current&&mounted.current){
    // Readers and conversion recovery must never observe a wallet whose first encrypted save failed.
    if(zone==='xmr'&&network==='mainnet'&&protectionRef.current!=='unprotected'){const shown=opened;onXmrSession?.(shown);void (shown as unknown as {identity?:()=>Promise<{primaryAddress:string;restoreHeight:number}>}).identity?.().then(id=>{if(mounted.current&&operation===epoch.current&&wallet.current===shown)onIdentity?.(id);}).catch(()=>{});}
    {const shown=opened;void (shown as unknown as {identity?:()=>Promise<{primaryAddress:string}>}).identity?.().then(id=>{if(mounted.current&&operation===epoch.current&&wallet.current===shown&&typeof id?.primaryAddress==='string')setWalletKey(id.primaryAddress);}).catch(()=>{});}
    setRecoveryOnly(recoveryMode||protectionRef.current==='unprotected');setMigrated(migratedFrom);setResendBlocked(opened.resendAvailable?.()===false);if(!restore)forgetSiloFile(zone);if(network==='mainnet'){if(fresh)markBackup(false);else setNeedsBackup(!recoveryProven.current);}void navigator.storage?.persist?.().catch(()=>false);sessionSecret.current=secret;setReceive(address);setCoverage('not checked');setSyncError(null);setLastCheckedAt(null);setSeed('');if(zone==='xmr'&&!recoveryMode){void opened.balance().then(saved=>{if(!mounted.current||operation!==epoch.current||wallet.current!==opened)return;setCachedAmount(saved.amount);try{const at=Number(localStorage.getItem(`grain-silo-xmr-synced-at:${network}`));setCachedAt(Number.isSafeInteger(at)&&at>0?at:null);}catch{setCachedAt(null);}}).catch(()=>{/* No saved balance to show: the card says it is syncing. */});}
    const restoredPending=opened.pending();
    // No eager re-association needed here: depositMetaFor() re-resolves (and re-validates against the restored
    // review's own address+amount) lazily, every time it's actually needed -- see its own comment above.
    if(!restoredPending)persistDepositMeta(null,depositScope); // Nothing pending: any leftover persisted meta refers to a concluded deposit.
    setDraft(restoredPending);if(zone==='xmr'){shared.unlock.setOpen('xmr');if(!viaShared)shared.share(secret,generationAtStart);}}
  }catch(failure){siloOpenMark('failed',zone);if(opened){siloOpenMark('cleanup-close',zone);await opened.close().catch(()=>{});siloOpenMark('cleanup-closed',zone);}if(operation!==epoch.current||!mounted.current)return;wallet.current=null;onIdentity?.(null);onXmrSession?.(null);onConversionBridge?.(null);onAtomicBridge?.(null);void watchHolder.current.dispose();conversionJournal.current?.close();conversionJournal.current=null;releaseSession.current?.();releaseSession.current=null;setReceive('');if(ownNode.choice.kind==='own'&&stage==='wallet')ownNode.setFailed(true);const reason=failure instanceof Error?failure.message:'';if(auto!==undefined&&zone==='xmr')shared.unlock.report('xmr',reason==='This wallet is already open in another tab.'?'in-use':stage==='decrypt'&&(failure as {siloDecrypt?:string}|null)?.siloDecrypt==='auth'?'wrong':'error');if(viaShared){setPassphrase('');if(restore&&auto===undefined)setOwnPass(true);}setError(reason==='silo-create-verify'?'The new wallet could not be verified with this passphrase, so it was not kept. Nothing was created and nothing is at risk. Please try again.':reason==='stored-wallet'?'A different encrypted wallet for this network is already stored in this browser. Unlock it, or remove it under \u201cCan\u2019t unlock? Remove this wallet from this browser\u201d below (you do not need its passphrase), then import your backup.':reason==='This wallet is already open in another tab.'?'This wallet is already open in another tab. Lock it there first.':reason==='engine-outdated'?'The node and this wallet engine disagree about the active Zcash consensus rules. New ZEC wallets, receiving and payments are disabled until node and engine compatibility is verified. An existing wallet opens in recovery mode, and its phrase can also be read without connecting (below).':reason==='No encrypted backup.'?'No encrypted backup for this network is stored in this browser.':reason==='Backup network mismatch.'?'This backup is for a different network.':siloLoadMessage(failure)??(stage==='decrypt'?(auto!==undefined&&(failure as {siloDecrypt?:string}|null)?.siloDecrypt==='auth'?'This Monero wallet uses a different passphrase. Enter it below. Nothing was changed.':decryptMessage(failure,secret,backupShape)):`${stageMessages[stage]} [silo:${stage}]`));}
  finally{if(mounted.current&&operation===epoch.current){working.current=false;setBusy(false);siloOpenMark('clear-busy',zone);}}
 }
 function upgradeFailure(failure:unknown){if(failure instanceof Error&&failure.message==='engine-outdated'){setRecoveryOnly(true);setReceive('');setBalance(null);setHistory(null);setSpendable(null);setPools(null);setError('The node reports an unsupported Zcash upgrade or network. This session is recovery-only. Export the encrypted backup; pending payments remain held.');return true;}return false;}
 // A new XMR subaddress is shown only after the encrypted backup that records it is saved.
 async function exchangeAddress():Promise<string|null>{
  const active=wallet.current;if(!active||busy||working.current)return null;
  const operation=epoch.current;const allowed=()=>getXmrEnabled&&network==='mainnet'&&release.ready&&Boolean(reviewedOrigin)&&!needsBackup&&!recoveryOnly&&wallet.current===active&&operation===epoch.current&&mounted.current;
  if(!allowed())return null;working.current=true;setBusy(true);setError('');
  try{return await siloPrepareExchangeAddress(active,()=>save(active,operation),allowed);}
  catch{if(operation===epoch.current&&mounted.current)setError('The exchange address could not be saved. The external link remains disabled.');return null;}
  finally{working.current=false;if(operation===epoch.current&&mounted.current)setBusy(false);}
 }
 async function newAddress():Promise<string|null>{const active=wallet.current;if(!active?.newReceive||busy||working.current)return null;const operation=epoch.current;working.current=true;setBusy(true);setError('');try{const address=await siloNewReceiveAddress(active,()=>save(active,operation));if(operation!==epoch.current||!mounted.current)return null;setReceive(address);return address;}catch(failure){if(operation!==epoch.current)return null;const reason=failure instanceof Error?failure.message:'';setError(reason==='requests-gated'?'New addresses are off for this wallet because it was restored from the recovery phrase alone: an address could be one that was handed out before. Keep using the current receive address, or restore from the encrypted backup.':reason==='subaddress-gap'?'Fifty new addresses have not received anything yet. Reuse one of them, or wait until one receives a payment; a restore might not find payments to addresses further ahead.':reason==='subaddress-limit'?'This wallet reached the supported number of receive addresses. Reuse an existing one.':'A new address could not be created and saved. The address shown before still works.');return null;}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 // Request XMR: a fresh one-time subaddress per request, saved with the encrypted backup before it is shown (same rule as newAddress).
 async function createRequest(input:{amountAtomic:bigint|null;note:string|null}):Promise<{address:string}|null>{const active=wallet.current as unknown as (NativeWallet&SiloRequestWallet)|null;if(!active?.createRequest||busy||working.current)return null;const operation=epoch.current;working.current=true;setBusy(true);setError('');let made:{address:string;index:number}|null=null;try{made=await active.createRequest(input);await save(active,operation);if(operation!==epoch.current||!mounted.current)return null;await active.commitRequest(made.index);return made;}catch(failure){if(made){try{await active.discardRequest(made.index);}catch{/* Never committed, so it stays hidden for this session even if the label could not be cleared. */}}if(operation!==epoch.current)return null;const reason=failure instanceof Error?failure.message:'';setError(reason==='requests-gated'?'Requests are off for this wallet because it was restored from the recovery phrase alone, so earlier requests cannot be known and an address could be handed out twice. Restore from the encrypted backup to use Requests.':reason==='subaddress-gap'?'Fifty requests or addresses have not been paid yet. Wait until one is paid, or use an open request again.':reason==='subaddress-limit'?'This wallet reached the supported number of addresses.':'The request could not be created and saved. Nothing was shown, so nobody can pay it.');return null;}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 async function sync(saveCache=true){syncOutcome.current='skipped';const connectionVersion=connectivityEpoch.current;const active=wallet.current;if(!active||busy||working.current)return;if(!navigator.onLine){setSyncError('Offline. Reconnect, then sync to check this wallet.');syncOutcome.current='failed';return;}const operation=epoch.current;working.current=true;setBusy(true);setLongSync(false);setSyncing(true);setError('');setCoverage('not checked');setBalance(null);setSpendable(null);setPools(null);setHistory(null);try{await active.sync();if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');if(active.paymentStatus){const progress=await active.paymentStatus();if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');setPaymentStatus(progress);}const settling=active.pending() as Draft|null,paidTo=settling?.attempted&&!settling.failed&&typeof settling.review?.address==='string'?settling.review.address:null;const outcome=await active.reconcile(()=>save(active,operation));if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');if(outcome==='confirmed'){if(paidTo)await rememberRecipient(paidTo);persistDepositMeta(null,depositScope);setDraft(null);setPaymentStatus(null);setConfirmed(false);setReceipt(previous=>/^[a-f0-9]{64}$/.test(previous)?previous:'Payment confirmed by the local wallet scan.');setReceiptConfirmed(true);}else if(outcome==='failed'){setDraft(active.pending());setConfirmed(false);setReceipt('');setError('According to the chain your node reports, every transaction of this payment is unmined and at least 100 blocks past its own expiry height, deeper than zcashd and Zebra will reorganise. Review it, then release the hold to allow a new payment.');}else if(outcome==='reported-failed'){setDraft(active.pending());setConfirmed(false);setError('The wallet reports this payment as failed, but that does not prove it can never be mined. The hold stays. You may resend the same signed payment; no replacement is allowed until it confirms or provably expires.');}const result=await active.balance();if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');let transactions:History|null=null,historyFailed=false;try{transactions=await active.history();if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');}catch{if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');transactions=null;historyFailed=true;}// After a scan, the address on screen may have received a payment (a phrase restore shows subaddress 1 before it knows).
   // Move to an unused one; it is shown only after the backup that records it is saved.
   let rotated:string|null=null;if(zone==='xmr'){const next=await active.receive();if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');if(next!==receive)rotated=next;}
   if(saveCache||rotated)await save(active,operation);if(operation!==epoch.current||!mounted.current)return;if(!navigator.onLine||connectionVersion!==connectivityEpoch.current)throw Error('offline');setBalance(result.amount);setSpendable(result.unlocked);setPools(result.pools??null);setCoverage(result.status??'local wallet scan');setHistory(transactions);if(rotated)setReceive(rotated);setSyncError(null);// The balance is current, but a history read that failed is not reported as updated (Activity shows that history).
syncOutcome.current=historyFailed?'failed':'updated';{const now=Date.now();setLastCheckedAt(now);if(zone==='xmr'){setCachedAmount(result.amount);setCachedAt(now);try{localStorage.setItem(`grain-silo-xmr-synced-at:${network}`,String(now));}catch{/* The time is only a label. */}}}}catch(failure){syncOutcome.current='failed';if(operation===epoch.current){setSyncError(navigator.onLine?'Synchronization did not finish. Sync again to check the balance.':'Offline. Reconnect, then sync to check this wallet.');setCoverage('not checked');setBalance(null);setHistory(null);setSpendable(null);setPools(null);setPaymentStatus(previous=>previous?{...previous,confirmations:null,status:'not checked'}:null);}if(operation===epoch.current&&!upgradeFailure(failure))setError('Sync or encrypted cache save did not finish. Balances remain partial; keep your last encrypted backup.');}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);setSyncing(false);}}}
 // `held`: after the early release below another save may own the wallet; this export must not free it a second time.
 async function exportBackup(){const active=wallet.current;if(!active||busy||working.current)return;const operation=epoch.current,startedAt=Date.now();let held=true;
  // Membership of a combined export is fixed now, before sealing; a wallet that locks meanwhile makes the export refuse (D2).
  const started=backupParts?.snapshot(),expected=started?.open??[];working.current=true;setBusy(true);setError('');try{const envelope=await exportEnvelope(active,operation);if(operation!==epoch.current||!mounted.current)return;
   // Sealed. Release the wallet before queueing behind other zones' exports: a combined export started elsewhere may need this
   // zone's envelope while this one waits its turn, and holding the lock here would deadlock the two.
   working.current=false;held=false;
   // One file for the whole wallet when the workspace registry is present and other zones are open; every export carries its own identifier, so no file name repeats.
   const own=envelope as Record<string,unknown>,id=siloBackupExportId();
   let exported:SiloBackupExport=zone==='xmr'&&backupParts?await backupParts.exportWith('xmr',own,expected,started?.revision):{exportId:id,fileName:zone==='xmr'?siloBackupFileName(own,id):`grain-silo-${zone}-${network}-${id}.encrypted.json`,file:own,zones:zone==='xmr'?['xmr']:[],excluded:[]};
   // Address book: a combined file also carries the saved contacts, sealed with this wallet's passphrase (never in plain text). A failure
   // here never blocks the wallet backup; it is reported below the button instead.
   let contactsNote='';
   if(zone==='xmr'){try{const saved=readSiloContacts(localStorage).contacts as SiloContact[];if(saved.length){const withContacts=await attachSiloContacts(exported.file,saved,sessionSecret.current||passphrase);if(withContacts!==exported.file)exported={...exported,file:withContacts as Record<string,unknown>};}}catch{contactsNote='The wallet backup was saved, but your contacts could not be added to it. Add them from Settings, Contacts.';}}
   exportMark.current={cipher:String((own as {ciphertext?:unknown}).ciphertext??''),issued:issuedCount.current};
   if(operation!==epoch.current||!mounted.current)return;
   // The save link stays available after an automatic download too: the browser never reports whether a file was saved (D5).
   // Android app: the step is done only after the app reports the file written (startSiloBackupSave); the web marks it at once, as before.
   const receipt={exportId:exported.exportId,epoch:operation};pendingNativeExport.current={...receipt,exported};const done=exported;setSaveLink(startSiloBackupSave(prepareSiloBackupDownload({...exported,startedAt}),{saved:()=>{if(!mounted.current||!siloSaveReceiptApplies(pendingNativeExport.current,{exportId:receipt.exportId,epoch:epoch.current}))return;pendingNativeExport.current=null;setExported(true);setLastExport(done);},failed:message=>{if(mounted.current&&siloSaveReceiptApplies(pendingNativeExport.current,{exportId:receipt.exportId,epoch:epoch.current}))setError(message);}}));if(contactsNote)setError(contactsNote);try{const identity=savedBackupIdentity.current;if(!identity)throw Error();setBackupStatus(recordSiloBackupEvent(localStorage,identity,'export-initiated'));}catch{setBackupStatus(null);}}catch(failure){setError((failure as {siloExport?:string}|null)?.siloExport&&failure instanceof Error?failure.message:'Encrypted backup export failed. Keep the wallet open until recovery is saved.');}finally{if(operation===epoch.current&&mounted.current){if(held)working.current=false;setBusy(false);}}}
 // Backup drill: the backup must open with its passphrase and hold this wallet's recovery phrase. Nothing is shown or written.
 // Receive addresses issued by this session (Receive, a new address, a Convert quote) and the file this session last exported: a backup verified
 // a little after its export is still current when nothing was issued in between (siloAcceptReceiveState).
 // Balance from the encrypted local state, shown (flagged as not final) while the automatic sync runs, and the passphrase of this session so an automatic
 // sync can save its result without a prompt (it lives only in memory, exactly like the typed passphrase, and is cleared on lock).
 const [importNote,setImportNote]=useState('');
 const pendingVerify=useRef<{imported:unknown;secret:string}|null>(null);
 useEffect(()=>{if(busy||working.current||!pendingVerify.current||!wallet.current)return;const queued=pendingVerify.current;pendingVerify.current=null;void verifyBackup(queued.imported,queued.secret);});
 // While the first-run path is saving and proving its one file (iPhone app, idea 3) the first sync waits, so the file cannot go out of date in between.
 const firstWallets=useSiloFirstWallets();
 // Automatic sync (XMR): once when the wallet opens, and again when the tab becomes visible after at least ten minutes. It runs the same scan through the same node as
 // the Sync and save button (nothing new is sent), never overlaps another operation, and the button stays for a manual refresh.
 useEffect(()=>{syncRef.current=sync;});
 useEffect(()=>{if(zone!=='xmr'||!receive||recoveryOnly||firstWallets.hold||busy||working.current||!wallet.current||!online||autoSyncEpoch.current===epoch.current)return;autoSyncEpoch.current=epoch.current;autoSyncAt.current=Date.now();void sync();});
 useEffect(()=>{if(zone!=='xmr')return;const visible=()=>{if(document.visibilityState!=='visible'||!wallet.current||Date.now()-autoSyncAt.current<600_000)return;autoSyncAt.current=Date.now();void syncRef.current();};document.addEventListener('visibilitychange',visible);return()=>document.removeEventListener('visibilitychange',visible);},[zone]);
 const issuedCount=useRef(0),exportMark=useRef<{cipher:string;issued:number}|null>(null);
 async function verifyBackup(imported?:unknown,secretOverride?:string):Promise<SiloFirstVerdict>{
  const active=wallet.current;
  // Never silent: a verify that cannot start says why. While the wallet is busy (a first sync can take a long time in a new browser) the file is kept
  // and verified automatically as soon as the wallet is free; nothing is marked verified before that.
  if(!active){setVerifyResult({ok:false,text:'Open this wallet first, then verify the file.'});return 'busy';}
  if(busy||working.current){pendingVerify.current={imported,secret:secretOverride??verifyPassphrase};setVerifyResult({ok:false,text:'This wallet is busy (for example syncing for the first time). This file will be verified automatically as soon as it is done. Nothing else to do. Receive stays locked until then.'});return 'busy';}
  const operation=epoch.current,secret=secretOverride??verifyPassphrase;working.current=true;setBusy(true);setVerifyResult(null);let shape='';
  try{
   let envelope=imported;if(envelope===undefined){const store=await siloStore();try{envelope=await store.read(zone,network);}finally{store.close();}}
   if(!envelope)throw Error('No encrypted backup.');shape=describeSiloEnvelope(envelope);
   const result=await verifySiloBackup(envelope,secret,{zone,network,current:await walletBackup(active) as {seed?:string;height?:number;pending?:unknown}});
   const mark=exportMark.current,receiveOk=siloAcceptReceiveState(result,{sameFileAsLastExport:Boolean(mark&&mark.cipher&&imported!==undefined&&String((imported as {ciphertext?:unknown}).ciphertext??'')===mark.cipher),issuedSinceExport:mark?issuedCount.current-mark.issued:1});
   if(operation!==epoch.current||!mounted.current)return 'busy';
   if(imported!==undefined&&siloBackupProvesRecovery(result,receiveOk))markBackup(true);
   if(siloBackupProvesRecovery(result,receiveOk)){await backupMetadata(envelope,operation,'verified-local');try{const store=await siloStore();try{const current=await store.read(zone,network);if(current)await backupMetadata(current,operation);}finally{store.close();}}catch{if(operation===epoch.current&&mounted.current)setBackupStatus(null);}}if(operation!==epoch.current||!mounted.current)return 'busy';
   setVerifyResult(result.samePhrase&&result.sameAccount?{ok:result.safeBirthday&&receiveOk&&result.sameConversionRecovery&&!(result.openWalletPending&&!result.samePendingPayment),text:`This backup opens with the same recovery phrase and account as this wallet${result.sameBirthday?' and wallet birthday':`; its birthday (${result.birthday??'not recorded'}) differs from this wallet's${result.safeBirthday?', but starts no later than its recorded scan height':'; recovery coverage is not verified: export a new backup now'}`}.${result.openWalletPending&&!result.samePendingPayment?' The current pending payment has not been verified in this backup: export a new backup now.':''}${receiveOk?'':result.receiveGap==='addresses'?` This wallet now knows ${result.walletAddresses} receive addresses and this backup records ${result.backupAddresses}: the wallet created or found addresses after this file was exported. Export a new backup and verify that new file straight away, without opening Receive or Convert in between. If this keeps happening, wait until the wallet finishes syncing and try again.`:result.receiveGap==='receive-address'?' This wallet\'s current receive address is not the one recorded in this backup. Export a new backup and verify that file without opening Receive or Convert in between.':result.receiveGap==='scan-cache'?' This backup does not include the wallet cache that this wallet\'s known addresses need. Keep the wallet open and export the full encrypted backup again.':' The current receive-address recovery metadata is missing or out of date in this backup: export a new backup now.'}${result.sameConversionRecovery?'':' Current conversion recovery attempts are missing from this backup: export a new backup now.'} No recovery phrase was shown and the wallet backup was unchanged. A successful local check date is recorded when storage permits. This check does not prove a funded restore on another device.`}:{ok:false,text:'This backup opens, but it belongs to a different wallet and will not restore this one. Export a new backup.'});
   const verdict=siloBackupProvesRecovery(result,receiveOk)?'ok':result.samePhrase&&result.sameAccount?'older':'different';if(imported!==undefined)noteSiloFileCheck('xmr',verdict);return verdict;
  }catch(failure){
   if(operation!==epoch.current||!mounted.current)return 'busy';const reason=failure instanceof Error?failure.message:'';
   setVerifyResult({ok:false,text:reason==='Backup network mismatch.'?'This backup is for a different network.':reason==='No encrypted backup.'?'No encrypted backup for this network is stored in this browser.':(failure as {siloDecrypt?:string}|null)?.siloDecrypt?decryptMessage(failure,secret,shape):'The backup could not be checked. Nothing was changed.'});
   return (failure as {siloDecrypt?:string}|null)?.siloDecrypt==='auth'?'passphrase':'file';
  }finally{setVerifyPassphrase('');if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}
 }
 // First-run path (iPhone app, idea 3): this wallet's own create, restore and backup check, run from one screen for both wallets.
 const errorNow=useRef('');useEffect(()=>{errorNow.current=error;},[error]);
 const firstOpened=async(run:()=>Promise<unknown>)=>{await run();await siloSettle();return wallet.current?'':errorNow.current||'The wallet was not opened. Nothing was changed.';};
 const checkLatest=useRef(verifyBackup);useEffect(()=>{checkLatest.current=verifyBackup;});
 useSiloFirstOffer(zone==='xmr'?'xmr':null,permitted&&hydrated&&(!stored||Boolean(receive)),{
  make:value=>firstOpened(()=>load(false,undefined,undefined,value)),
  restore:async(file,value)=>{let part:unknown;try{part=siloBackupPart(file,'xmr',network);}catch(failure){return failure instanceof Error?failure.message:'This file could not be read.';}return firstOpened(()=>load(true,part,undefined,value));},
  prove:async(file,value)=>{let part:unknown;try{part=siloBackupPart(file,'xmr',network);}catch(failure){return (failure as {siloBackup?:string}|null)?.siloBackup==='zone-missing'?'missing':'file';}
   for(let waited=0;working.current&&waited<60000;waited+=100)await new Promise(resolve=>setTimeout(resolve,100));if(working.current)return 'busy';await siloSettle();return checkLatest.current(part,value);}});
 // The recovery phrase and words typed into its quiz never outlive the page leaving the screen (app switcher, another app, a
 // locked phone): they are cleared and a reveal still in flight is fenced, so returning shows the hidden state (mobile review,
 // 24 Nov 2026; lib/silo/secret-view-fence.mjs). Only the quiz's word positions, which are not secret, stay.
 const secretView=useRef(createSecretViewFence(()=>{}));
 useEffect(()=>{const fence=createSecretViewFence(()=>{setRecovery('');setQuizAnswer({first:'',second:''});});secretView.current=fence;return fence.install();},[]);
 async function reveal(){if(!wallet.current||busy||working.current)return;const operation=epoch.current,ticket=secretView.current.begin();working.current=true;setBusy(true);try{const backup=await wallet.current.backup() as {seed?:string};if(typeof backup.seed!=='string')throw Error('No recovery phrase.');if(operation!==epoch.current||!secretView.current.stillShown(ticket)||!mounted.current)return;setRecovery(backup.seed);if(needsBackup){const count=backup.seed.trim().split(/\s+/).length,pick=new Uint32Array(2);crypto.getRandomValues(pick);const first=pick[0]%count;let second=pick[1]%(count-1);if(second>=first)second++;setQuiz({first:Math.min(first,second),second:Math.max(first,second)});setQuizAnswer({first:'',second:''});}setTimeout(()=>{if(operation===epoch.current&&mounted.current){setRecovery('');setShowRecovery(false);}},30000);}catch{setError('Recovery phrase was not available. Keep the encrypted backup.');}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 // The phrase counts as saved only when two of its words, asked at random, are typed back after it is hidden.
 async function checkQuiz(){if(!quiz||!wallet.current||busy||working.current)return;const operation=epoch.current;working.current=true;setBusy(true);try{const backup=await wallet.current.backup() as {seed?:string};const words=(backup.seed??'').trim().split(/\s+/),typed=[quizAnswer.first,quizAnswer.second].map(word=>word.trim().toLowerCase());if(operation!==epoch.current||!mounted.current)return;if(typed[0]===words[quiz.first]?.toLowerCase()&&typed[1]===words[quiz.second]?.toLowerCase()){markBackup(true);setQuiz(null);setRecovery('');setShowRecovery(false);}else setError('Those words do not match the recovery phrase. Reveal it again and check what you wrote down.');}catch{setError('The recovery phrase could not be checked.');}finally{setQuizAnswer({first:'',second:''});if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 function verifyFile(file:File|undefined,typed?:string){if(!file)return;if(file.size>(zone==='xmr'?192:24)*1024*1024){setVerifyResult({ok:false,text:'Backup exceeds the supported size.'});return;}void file.text().then(text=>{const parsed=JSON.parse(text);return verifyBackup(zone==='xmr'?siloBackupPart(parsed,'xmr',network):parsed,typed);}).catch(failure=>{setVerifyPassphrase('');setVerifyResult({ok:false,text:(failure as {siloBackup?:string})?.siloBackup&&failure instanceof Error?failure.message:'Invalid encrypted backup file.'});});}
 // `busy` is this render's copy of `working`; a caller that already holds the live check (the swap bridge, which may run on a
 // render from just before a save released the wallet) passes live=true so a stale copy cannot drop the request silently.
 async function prepareWith(address:string,amountText:string,meta?:{orderId:string;expiresAt:number},live=false):Promise<string|null>{const fail=(message:string)=>{setError(message);return message;};if(!wallet.current||(busy&&!live)||working.current)return live?'The Monero wallet is busy. Try again in a moment.':null;// A swap's joint address is paid once, by the swap itself: a hand-made payment to it (the form left filled after the swap's
  // own send, or a pasted address) would be lost to the swap, so it is refused here.
  if(!meta?.orderId?.startsWith('atomic:')&&(conversionJournal.current?.atomicRecords?.()??[]).some((r:{jointAddress?:string})=>r?.jointAddress===address.trim()))return fail('This is a swap\'s own Monero address. The swap sends to it by itself; nothing was prepared.');
  if(needsBackup)return fail('Verify this wallet\'s backup before sending. Nothing was prepared.');if(!navigator.onLine||syncError||lastCheckedAt===null)return fail('Sync this wallet successfully before preparing a new payment. Pending payments remain held.');
  if(meta&&Date.now()>=meta.expiresAt)return fail('This deposit order has expired. Recover the order in the conversion panel before trying again.');
  // The FULL persisted record (address+amountAtomic bound in, not just orderId/expiresAt) is built here, where
  // both are already known and exact -- see depositMetaFor's own comment for why the binding matters.
  const amountAtomic=meta?atomicOf(amountText):null;
  if(meta&&amountAtomic===null)return fail('The deposit amount could not be bound. Nothing was prepared.');
  const fullMeta=meta&&amountAtomic!==null?{...meta,address,amountAtomic:amountAtomic.toString()}:undefined;
  {const refusal=betaCheck(atomicOf(amountText));if(refusal)return fail(refusal);}const operation=epoch.current;working.current=true;setBusy(true);setError('');setVerifyResult(null);setReceipt('');setReceiptConfirmed(false);try{
   // A deposit's own deadline tracking must be durably recorded BEFORE the review is shown as staged -- a write
   // that cannot be verified means this deposit cannot be safely staged at all (owner, 29 Oct 2026). Opus's
   // round-6 review: if actions.prepare() below then fails, or this operation is superseded (epoch changed)
   // before it resolves, the record written here must be cleared again -- otherwise it lingers as an apparent
   // obligation for a deposit that was never actually staged, which depositMetaFor() would then have to treat as
   // unverifiable/blocking on a later, unrelated prepare that happens to reuse the same address+amount.
   if(fullMeta&&!persistDepositMeta(fullMeta,depositScope))return fail('The deposit\'s own deadline could not be durably recorded in this browser (storage blocked or full). Nothing was prepared; check your browser\'s storage settings and try again.');
   const actions=xmrActions(wallet.current),result=await actions.prepare({address,amount:amountText});if(operation!==epoch.current||!mounted.current){if(fullMeta)clearOwnDepositMeta(fullMeta,depositScope);void actions.discard(result).catch(()=>{});return live?'The wallet changed while the payment review was prepared. Nothing was sent.':null;}if(fullMeta)depositMeta.set(result.review,fullMeta);setDraft(result);setPaymentStatus(null);setConfirmed(false);return null;}catch(failure){if(fullMeta)clearOwnDepositMeta(fullMeta,depositScope);if(upgradeFailure(failure))return 'The node reports an unsupported upgrade or network.';return fail((failure as {siloAddressCode?:string}|null)?.siloAddressCode&&failure instanceof Error?failure.message:`Transfer review could not be prepared. Check the address, network, amount, spendable balance and synchronization. Reason: ${siloFailureReason(failure)}.${zone==='xmr'&&pendingAmount!==null&&pendingAmount!=='0'?' Part of your balance is still confirming and cannot be sent until it has 10 confirmations. Send an amount up to Available to spend, or wait.':''}`);}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 function prepare(){return prepareWith(recipient.trim(),amount.trim());}
 // Cancelling goes through the action adapter (review N5): with account sync on, the account reservation is retired with the
 // draft; if that cannot complete, the review stays on screen with a visible state and nothing is signed or sent.
 async function discardReview(){const active=wallet.current;if(!draft||draft.attempted||busy||working.current)return;const operation=epoch.current;working.current=true;setBusy(true);setError('');
  try{if(active)await xmrActions(active).discard(draft);else draft.cancel();if(operation!==epoch.current||!mounted.current)return;persistDepositMeta(null,depositScope);setDraft(null);setConfirmed(false);}
  catch{if(operation===epoch.current&&mounted.current)setError('The review could not be fully cancelled: its reservation may still be recorded. Nothing was signed or sent; sync and cancel again.');}
  finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 async function submit(){if(!draft||!(confirmed||knownRecipient===true||swapBound)||busy||working.current)return;if(needsBackup&&!draft.attempted){setError('Verify this wallet\'s backup before sending. Nothing was signed or sent.');return;}if(largeShare&&!draft.attempted&&!amountReentered){setError('Type the amount again to send this large share of your balance.');return;}
  // A conversion order's own deposit window (its expiresAt) still binds at the moment of sending, not only when the review was staged.
  let atomicFunding:Record<string,unknown>|null=null;
  {const resolved=depositMetaFor(draft.review,depositScope);
   if(resolved.kind==='unverifiable'){setError('This payment\'s deposit-order deadline could not be verified in this browser (a saved record is missing, corrupted, or for a different payment). Nothing was sent. Recover the order in the conversion panel before retrying.');return;}
   if(resolved.kind==='bound'&&Date.now()>=resolved.meta.expiresAt){setError('This deposit order expired while the review was open. Recover the order in the conversion panel; nothing was sent.');return;}
   // A no-bridge swap payment goes out only while its swap is still open and not refunded (H6).
   if(resolved.kind==='bound'&&resolved.meta.orderId.startsWith('atomic:')){
    const swapId=resolved.meta.orderId.slice(7),record=conversionJournal.current?.atomicRecords?.().find((x:{swapId?:string})=>x.swapId===swapId) as {status?:string;refundSeen?:boolean}|undefined;
    if(!record||record.status==='done'||record.status==='rejected'||record.status==='watching'||record.refundSeen){setError('This swap is no longer open, so its Monero payment was not sent. Cancel this review.');return;}
    atomicFunding={...record,fundingAttempted:Date.now()};}}
  // A pause or a cap change that arrived after the review was prepared still stops the submission (restored pending payments too); the review stays on screen.
  {const refusal=betaCheck(atomicOf(draft.review?.amount));if(refusal){setError(refusal);return;}}
  if(!navigator.onLine){setError('Offline. This payment remains held; reconnect and check its outcome before retrying the same signed payment.');return;}const operation=epoch.current;working.current=true;setBusy(true);setError('');setVerifyResult(null);try{const opened=wallet.current;if(!opened)throw Error('Wallet locked.');const persist=()=>{if(wallet.current!==opened)throw Error('Wallet locked.');return save(opened,operation);};
 // The swap record says "payment may have gone out" durably BEFORE the payment is sent, so a later scan failure can never retire it unrecovered (H6).
 if(atomicFunding){const journal=conversionJournal.current;if(!journal)throw Error('Wallet locked.');await journal.saveAtomic(atomicFunding);tellSwaps();await persist();}
 const result=await xmrActions(opened).submit(draft,persist);if(operation!==epoch.current||!mounted.current)return;setReceiptKind('payment');setReceipt(result);setConfirmed(false);if(atomicFunding){setRecipient('');setAmount('');setReentry('');}setPaymentStatus(zone==='xmr'?{confirmations:null,target:10,status:'not checked'}:null);if(wallet.current)await save(wallet.current);}catch(failure){if(!upgradeFailure(failure))setError('Submission or cache saving could not be verified. A transaction may already have reached the node. Keep this review; retry only the same signed transfer, and do not prepare a replacement.');}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 async function releasePayment(){const active=wallet.current;if(!active||!draft?.failed||busy||working.current)return;const operation=epoch.current;working.current=true;setBusy(true);setError('');try{await active.release(()=>save(active,operation));if(operation!==epoch.current||!mounted.current)return;persistDepositMeta(null,depositScope);setDraft(null);setConfirmed(false);setReceipt('Failed payment released after a fresh local scan. Its funds were not spent.');setReceiptConfirmed(false);}catch(failure){if(operation===epoch.current&&!upgradeFailure(failure))setError('The hold was kept. Sync again; only a payment that provably can no longer be included can be released.');}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 async function cancelPayment(){const active=wallet.current;if(!active?.cancelByConflict||!draft?.attempted||draft.failed||!cancelConfirmed||busy||working.current)return;const operation=epoch.current;working.current=true;setBusy(true);setError('');try{const hash=await xmrActions(active).cancel(()=>save(active,operation));if(operation!==epoch.current||!mounted.current)return;setCancelConfirmed(false);setReceiptKind('cancellation');setReceipt(hash);setReceiptConfirmed(false);setPaymentStatus(await active.paymentStatus?.()??null);}catch(failure){if(operation===epoch.current)setError(failure instanceof Error?failure.message:'The payment could not be cancelled. Nothing was released.');}finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 // Removing this browser's copy requires its passphrase and is refused while a payment is pending.
 // Offline recovery: decrypt and show recovery material. No wallet engine, node, session or write is involved.
 async function recoverOffline(imported?:unknown){if(busy||working.current)return;const operation=epoch.current;working.current=true;setBusy(true);setError('');setOffline(null);
  try{let envelope=imported;if(envelope===undefined){const store=await siloStore();try{envelope=await store.read(zone,network);}finally{store.close();}}
   const result=await recoverSiloOffline(envelope,passphrase,{zone,network});if(operation!==epoch.current||!mounted.current)return;setOffline(result);setTimeout(()=>{if(mounted.current)setOffline(null);},60000);}
  catch{if(operation===epoch.current)setError('Nothing was decrypted. Check the passphrase and that the backup is for this network.');}
  finally{if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 async function removeLocal(){if(!removeAcknowledged||removeWord.trim()!=='REMOVE'||busy||working.current||wallet.current)return;const operation=++epoch.current;working.current=true;setBusy(true);setError('');let session:(()=>void)|null=null;try{session=await acquireSiloSession(zone,network);const store=await siloStore();try{
   // Phone apps: a copy this device can no longer open is removed without reading it (the typed REMOVE and the backup checkbox are the safeguards, as for a forgotten passphrase).
   const occupancy=(store as {occupancy?:(zone:string,network:string)=>Promise<'empty'|'stored'|'unwrapped'|'unreadable'>}).occupancy,state=occupancy?await occupancy.call(store,zone,network):null;
   const stored=state==='unreadable'?null:await store.read(zone,network);if(!stored&&state!=='unreadable')throw Error('No stored wallet.');/* The passphrase is NOT required: someone who cannot unlock this wallet must still be able to clear the slot. When the typed passphrase does open it, a pending payment still blocks removal; when it does not, the typed REMOVE and the backup checkbox are the safeguards. */let payload:{pending?:unknown}|null=null;if(stored&&passphrase.length>=12){try{payload=await openSilo(stored,passphrase) as {pending?:unknown};}catch{payload=null;}}if(payload?.pending)throw Error('pending');if(operation!==epoch.current||!mounted.current)return;await store.remove(zone,network);if(zone==='xmr')void stopLockScreen();try{clearSiloRecoveryProof(localStorage,{zone,network});}catch{/* A removed wallet cannot transfer its exact-encrypted-copy proof to a new wallet. */}forgetSiloFile(zone);}finally{store.close();}setRemoveAcknowledged(false);setRemoveWord('');setPassphrase('');setReceipt(archives.length?`The active wallet's encrypted copy was removed. ${archives.length===1?'One archived backup from before the engine move remains':`${archives.length} archived backups from before the engine move remain`} in this browser and can still restore this wallet; delete ${archives.length===1?'it':'them'} separately below.`:'This browser\'s encrypted copy was removed. Only your exported backup or recovery phrase can restore it.');}catch(failure){if(operation===epoch.current)setError(failure instanceof Error&&failure.message==='pending'?'A payment is still pending in this wallet. Unlock it and resolve the payment before removing it.':'Nothing was removed. Try again.');}finally{session?.();if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 function exportArchive(key:string){void siloStore().then(async store=>{try{const envelope=await store.readArchive(key);if(!envelope)throw Error();const url=URL.createObjectURL(new Blob([JSON.stringify(envelope)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`grain-silo-${zone}-${network}-archived-${key.split(':')[3]}.encrypted.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}finally{store.close();}}).catch(()=>setError('The archived backup could not be exported.'));}
 // Deleting archives is separate from removing the active wallet. It needs the passphrase that opens every archive, and is refused
 // whenever an archive contains a signed payment; absence from a restored active wallet is not proof of settlement.
 async function deleteArchives(){if(!archiveAcknowledged||busy||working.current||wallet.current||!archives.length)return;const operation=++epoch.current;working.current=true;setBusy(true);setError('');let session:(()=>void)|null=null;try{session=await acquireSiloSession(zone,network);const store=await siloStore();try{const rows=await store.archives(zone,network);let archivedPayment=false;for(const row of rows){const payload=await openSilo(row.envelope,passphrase) as {pending?:unknown};if(payload?.pending)archivedPayment=true;}if(archivedPayment)throw Error('pending');if(operation!==epoch.current||!mounted.current)return;for(const row of rows)await store.removeArchive(row.key);}finally{store.close();}setArchiveAcknowledged(false);setPassphrase('');setReceipt('Archived backups from before the engine move were deleted from this browser. The active wallet, if any, is unchanged.');}catch(failure){if(operation===epoch.current)setError(failure instanceof Error&&failure.message==='pending'?'An archived backup contains signed payment recovery data. Keep this archive or its exported copy; automatic deletion is held until payment resolution is independently established.':'Nothing was deleted. Enter the passphrase of the archived backups.');}finally{session?.();if(operation===epoch.current&&mounted.current){working.current=false;setBusy(false);}}}
 // A submission that returned an identifier, with nothing reported wrong, needs no retry: show it as sent. An uncertain or
 // reported-failed broadcast keeps the full review so the same signed payment can be resent.
 const reviewDebit=draft&&!draft.attempted?(()=>{const amount=atomicOf(draft.review.amount),fee=atomicOf(draft.review.fee);return amount!==null&&fee!==null?amount+fee:null;})():null;
 // Sol (baf30097, M4): unknown debit or balance never waives the check.
 // A no-bridge swap's XMR lock: the swap itself derived and checked the joint address and bound the exact amount (deposit meta
 // 'atomic:<swapId>'), so asking the user to recheck the address or retype the amount adds nothing. Any other payment keeps both.
 const swapBound=Boolean(draft&&!draft.attempted)&&(()=>{const known=depositMetaFor(draft!.review,depositScope);if(known.kind!=='bound'||!known.meta.orderId.startsWith('atomic:'))return false;const amount=atomicOf(draft!.review.amount);return known.meta.address===draft!.review.address&&amount!==null&&known.meta.amountAtomic===amount.toString();})();
 const largeShare=Boolean(draft&&!draft.attempted)&&!swapBound&&siloLargeShare(reviewDebit,spendable);
 const amountReentered=largeShare&&draft!==null&&atomicOf(reentry.trim())!==null&&atomicOf(reentry.trim())===atomicOf(draft.review.amount);
 const nativeCosts=draft?siloNativeTransferCosts(draft.review,{balance,selfTransfer:draft.review.address===receive?true:null,fresh:online&&!syncError&&lastCheckedAt!==null}):null;
 // Said while typing, in the app only. betaCheck() still decides.
 const overCap=siloInApp()&&zone==='xmr'&&Boolean(beta)&&siloOverCap(amount,beta!.caps.xmrAtomic,12);
 const submission=siloNativeSubmissionPresentation(draft,{fresh:online&&!syncError&&!error&&!busy&&lastCheckedAt!==null,status:paymentStatus});
 const sent=Boolean(draft?.attempted&&!draft.failed&&receiptKind==='payment'&&receipt&&!receiptConfirmed&&!error);
 /* Cosmetic only: after a Monero payment was submitted in this page. done only when the wallet's own inclusion check says so; an error shows the plain state. */
 const xmrMoney=zone==='xmr'&&draft?.attempted?xmrSendMoneyPhase({attempted:true,failed:Boolean(draft.failed),checkedInclusion:Boolean(submission.checkedInclusion),error:Boolean(error)}):null,xmrMoneyAnimation=useSiloMoneyAnimationDismiss(xmrMoney&&xmrMoney!=='error'?'xmr-send':null);
 const name=zone==='xmr'?'Monero':'Zcash',networkLabel=network==='mainnet'?'Mainnet · real funds':zone==='xmr'?'Stagenet · test funds':'Testnet · test funds';
 // Display only: the part of the balance that is not yet spendable (incoming funds still confirming, change in flight).
 const pendingAmount=xmrLockedAmount(balance,spendable);
// XMR only: incoming payments still inside the 10-confirmation window, from this wallet's own history scan.
const pendingIncoming=zone==='xmr'&&history?xmrPendingIncoming(history.rows):[];const pendingOutgoing=zone==='xmr'&&history&&!paymentStatus?xmrPendingOutgoing(history.rows):[];const nextUnlockMinutes=xmrNextUnlockMinutes(pendingIncoming);const lockedSentence=zone==='xmr'?xmrLockedSentence(pendingAmount,nextUnlockMinutes,pendingAmount===null?'':siloUnits(pendingAmount,decimals)):null;
 const spendableShare=(()=>{try{if(balance===null||spendable===null||BigInt(balance)===0n)return 100;return Number(BigInt(spendable)*100n/BigInt(balance));}catch{return 100;}})();
 const confirmations=submission.confirmations??0;
 const privacy=<details className="silo-privacy-details"><summary>Privacy &amp; connection details</summary><dl className="silo-disclosure"><dt>What is protected</dt><dd>{disclosure.hidden}</dd><dt>What remains visible</dt><dd>{disclosure.visible}</dd><dt>Who can inspect it</dt><dd>{disclosure.observers}</dd></dl></details>;
 return <section ref={privateRoot} id={`silo-${zone}`} className="exposure-panel silo-zone silo-native-workspace" data-silo-ready={siloReadyState(hydrated)}>
  <SiloNativeWorkspaceHeader name={name} asset={asset} zone={zone} networkLabel={networkLabel}/>
  {zone==='xmr'&&<SiloPriceChart asset="XMR" name="Monero" enabled={prices} holding={receive&&!recoveryOnly?{atomic:balance,decimals}:undefined} realFunds={network==='mainnet'}/>}
  {!permitted&&<p role="status" className="silo-held">Real-funds actions are held pending release review. {release.reasons.join(' ')}</p>}
  {!receive&&!recoveryOnly&&vaultState!=='ready'?<div className="silo-unlock" role="status">{vaultState==='pending'?<p><SiloWaitDot/> Checking this phone&apos;s protected wallet copy…</p>:<p role="alert">This phone&apos;s wallet storage could not be checked. Nothing was changed. Close the app and open it again.</p>}</div>:!receive&&!recoveryOnly?<>
   <div className="silo-unlock">
    <div className="silo-unlock-title"><h3>{stored?`Unlock your ${name} wallet`:`Create a ${name} wallet`}</h3><p>{stored?'Unlock the encrypted wallet saved in this browser.':'Your keys are created and encrypted on this device.'}</p></div>
    {usingShared?<p className="silo-hint" role="status">Same passphrase as your other wallet. <button type="button" className="silo-textlink" disabled={busy} onClick={()=>setOwnPass(true)}>Use a different passphrase</button></p>:<div className="silo-fields"><label>{stored?'Wallet passphrase':'Choose a passphrase'}<SiloSecretField name="silo-passphrase" value={passphrase} onChange={event=>setPassphrase(event.target.value)} autoComplete={stored?'current-password':'new-password'} disabled={busy||!hydrated}/></label>{!stored?<label>Type the passphrase again<SiloSecretField name="silo-passphrase-confirm" value={confirmPass} onChange={event=>setConfirmPass(event.target.value)} autoComplete="new-password" disabled={busy||!hydrated}/></label>:null}</div>}
    {!stored&&passphrase.length>0&&(()=>{
     // Say why "Create" is unavailable instead of leaving a silently disabled button.
     const hint=passphrase.length<12?`${12-passphrase.length} more character${12-passphrase.length===1?'':'s'} needed (at least 12).`:siloPassphraseProblem(passphrase)?`For a new wallet: ${siloPassphraseProblem(passphrase)}`:null;
     return hint&&<p className="silo-hint" role="status" aria-live="polite">{hint}</p>;
    })()}
    {/* The custody facts come before Create on every screen (Sol, baf30097, M3). */}
    {!stored&&<SiloCustodyNote extra={zone==='xmr'?'Your wallet syncs through a Monero node, which sees your IP address and when you connect.':undefined}/>}
    <div className="exposure-actions">{/* The first button is the primary action: unlocking when a wallet is stored, creating otherwise. */}{(()=>{const create=<button key="create" className={stored?undefined:'silo-primary'} disabled={!hydrated||!accepted||!permitted||busy||(!stored&&(effective.length<12||Boolean(siloPassphraseProblem(effective))))} {...siloWhy([!hydrated||busy,'One moment, still working.'],[!accepted,'Accept the terms above first.'],[!stored&&(effective.length<12||Boolean(siloPassphraseProblem(effective))),'Choose a passphrase first. At least 12 characters.'])} onClick={()=>void load(false)}>{siloInApp()&&!stored?(seed.trim()?'Restore from recovery phrase':`Create ${name} wallet`):'Create or restore locally'}</button>,unlock=<button key="unlock" className={stored?'silo-primary':undefined} disabled={!hydrated||!accepted||!permitted||busy} onClick={()=>void load(true)}>Unlock local backup</button>;// In the app a phone with no stored wallet has nothing to unlock, so only Create (and restore from a file) are offered.
     return stored?[unlock,<SiloDeviceUnlockButton key="device"/>,create]:siloInApp()?[create]:[create,unlock];})()}<SiloFileThenPassphrase name="silo-import" chooseLabel="Restore from a backup file" actionLabel="Restore wallet" busy={busy} disabled={!hydrated||!accepted||!permitted} onChosen={()=>{setError('');setImportNote('');}} onSubmit={(file,typed)=>{if(file.size>(zone==='xmr'?192:24)*1024*1024){setError('Backup exceeds the supported size.');return;}
     // A combined Silo backup (Solana and Monero in one file) or this zone's own file: either way only this zone's sealed part is opened here.
     return file.text().then(text=>{const parsed=JSON.parse(text);if(mounted.current)setImportNote(zone==='xmr'?siloBackupFileNote(parsed,'xmr'):'');return load(true,zone==='xmr'?siloBackupPart(parsed,'xmr',network):parsed,undefined,typed);}).catch(failure=>setError((failure as {siloBackup?:string})?.siloBackup&&failure instanceof Error?failure.message:'Invalid encrypted backup.'));}}/></div>{importNote&&<p className="exposure-note" role="status">{importNote}</p>}
    <p className="silo-unlock-foot"><LockKeyhole size={14} aria-hidden="true"/>Encrypted on this device. Keep your recovery phrase private.</p>
   </div>
   <div className="silo-more">
    <SiloOwnNodeLink state={ownNode}/>
    {ownNode.enabled&&<SiloOwnNodePanel state={ownNode} network={network} silo={configuredNode} busy={busy||!hydrated}/>}
    <details className="silo-restore-options"><summary>Restore options &amp; connection</summary><div className="silo-fields"><label>Recovery phrase, only when restoring from a seed<SiloSecretField value={seed} onChange={event=>setSeed(event.target.value)} autoComplete="off" disabled={busy||!hydrated}/></label><label>Wallet restore or birthday height<input type="number" min="0" value={height} onChange={event=>setHeight(event.target.value)} disabled={busy||!hydrated}/></label><label>HTTPS node or gRPC-web endpoint<input value={node} onChange={event=>setNode(event.target.value)} autoComplete="off" spellCheck={false} disabled={busy||!hydrated||network==='mainnet'}/></label></div></details>
    <details className="silo-review"><summary>Recover without connecting</summary><p>Decrypts the encrypted backup in this browser and shows its recovery details. It does not contact a node, load the wallet engine or change the stored backup. Anyone who sees the phrase can spend the funds. Enter the backup&apos;s passphrase above.</p><div className="exposure-actions"><button disabled={busy||passphrase.length<12} onClick={()=>void recoverOffline()}>Show recovery phrase from this browser&apos;s backup</button><label className="silo-file">From a backup file<input type="file" accept="application/json,.json" disabled={busy||passphrase.length<12} onChange={event=>{const file=event.target.files?.[0];if(!file)return;if(file.size>(zone==='xmr'?192:24)*1024*1024){setError('Backup exceeds the supported size.');return;}void file.text().then(text=>{const parsed=JSON.parse(text);return recoverOffline(zone==='xmr'?siloBackupPart(parsed,'xmr',network):parsed);}).catch(failure=>setError((failure as {siloBackup?:string})?.siloBackup&&failure instanceof Error?failure.message:'Invalid encrypted backup.'));event.target.value='';}}/></label></div>{offline&&<div role="status"><code className="exposure-address">{offline.phrase}</code><p>Network {offline.network} · wallet birthday {offline.birthday??'not recorded'}{offline.account!==null?` · account ${offline.account}`:''}{offline.receiveAddresses?` · receive addresses handed out: ${offline.receiveAddresses} (account 0); another wallet must scan at least this many subaddresses`:''}</p>{offline.subaddressCacheRequired&&<p role="alert">Known receive addresses extend beyond the supported recovery lookahead. Keep the full encrypted backup with its wallet cache; a phrase-only or recovery-only restore may miss payments.</p>}{offline.conversionAttempts>0&&<p role="alert">This encrypted backup also holds {offline.conversionAttempts} saved conversion attempt(s). A recovery phrase alone does not restore their private recovery handles. Keep the encrypted file and check the original attempts before creating another order.</p>}{offline.pendingPayment&&<p role="alert">This backup holds a payment that has not been confirmed. Its signed transaction is stored only in the backup, not on the chain: keep this backup file. A phrase restore alone will not show or resend that payment.</p>}</div>}</details>
    {protection==='unreadable'&&<p role="alert">This phone can no longer open its protected copy of this wallet: the device key is gone or the copy was changed. Your funds are not affected. Remove this copy below, then restore the wallet from your backup file.</p>}
    {protection==='unprotected'&&<p className="exposure-note" role="status">This wallet is not protected by this phone&apos;s keystore yet. It opens for backup only: sending, swaps and sync stay off until protection succeeds, which is tried again every time this screen opens.</p>}
    <details className="silo-review silo-danger"><summary>Can&apos;t unlock? Remove this wallet from this browser</summary><p>This deletes only this browser&apos;s encrypted copy. Your funds stay on the blockchain, and the wallet can be restored from your backup file or recovery phrase. You do not need the passphrase to remove it. If a payment was in progress it can only be checked when the stored wallet&apos;s passphrase is entered above. Removal cannot be undone: export and verify a backup first.{archives.length?' This removes only the active wallet: archived backups from before the engine move stay in this browser until you delete them below.':''}</p><label><input type="checkbox" checked={removeAcknowledged} onChange={event=>setRemoveAcknowledged(event.target.checked)} disabled={busy||!hydrated}/>I exported and verified a backup of this {asset} wallet, or I have its recovery phrase.</label><label>Type REMOVE to confirm<input name="silo-remove-confirm" value={removeWord} onChange={event=>setRemoveWord(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy||!hydrated}/></label><button disabled={!removeAcknowledged||removeWord.trim()!=='REMOVE'||busy} onClick={()=>void removeLocal()}>Remove this browser&apos;s encrypted copy</button></details>
    {archives.length?<details className="silo-archives silo-danger"><summary>Archived backups from before the engine move ({archives.length})</summary><p>When a wallet moved to the current Zcash engine, its original encrypted backup was kept here unchanged. It holds the same recovery phrase and any payment that was pending at the time. Export it to keep a copy; importing it on another device moves it again.</p>{archives.map(key=><button key={key} disabled={busy} onClick={()=>exportArchive(key)}>Export archived backup</button>)}<p>Deleting archives does not touch the active wallet. Enter the passphrase of the archived backup above.</p><label><input type="checkbox" checked={archiveAcknowledged} onChange={event=>setArchiveAcknowledged(event.target.checked)} disabled={busy||!hydrated}/>I exported the archived backup or no longer need it.</label><button disabled={!archiveAcknowledged||busy||passphrase.length<12} onClick={()=>void deleteArchives()}>Delete archived backups</button></details>:null}
    {privacy}
   </div>
  </>:<>
   {recoveryOnly?<p role="alert">Recovery mode. The node and this wallet engine disagree about the active Zcash consensus rules, so it cannot show a receive address, scan or send. Do not send funds to an address shown by this version. Export the encrypted backup or view the recovery phrase and wallet birthday; keep the backup for any unconfirmed payment.</p>:<div className="silo-wallet-grid">
    <div className="silo-wallet-col" data-side>
     {needsBackup?<div id={`silo-${zone}-receive`} className="silo-inset silo-backup-gate" role="status"><h3>Back up before you receive</h3><p>This wallet exists only in this browser. Prove its recovery works before anyone sends funds to it. The receive address appears once that is done.</p>
      <ol className="silo-backup-steps"><li data-done={exported||undefined}><strong>Export the encrypted backup</strong> and move the file off this device.<div className="exposure-actions"><button className={exported?undefined:'silo-primary'} disabled={busy} onClick={()=>void exportBackup()}><Download size={17} aria-hidden="true"/>{exported?'Export again':'Export encrypted backup'}</button></div></li>
      <li><strong>Verify the exported file</strong> with its passphrase. Checking this browser&apos;s own copy does not count.<SiloFileThenPassphrase name="silo-gate" chooseLabel="Choose the exported file" actionLabel="Check this backup" onChosen={()=>setVerifyResult(null)} onSubmit={(file,typed)=>verifyFile(file,typed)}/>{verifyResult&&<p role="status" className={verifyResult.ok?'silo-verify-ok':'silo-verify-fail'}>{verifyResult.text}</p>}</li></ol>
      <p className="exposure-note">Or write the recovery phrase down offline: reveal it under Recovery phrase below, then type back the two words it asks for.</p></div>:<>
     <div id={`silo-${zone}-receive`} className="silo-inset silo-receive-panel"><SiloReceiveAddress key={receive} address={receive} asset={asset} network={network}/>{zone==='xmr'&&<div className="silo-new-address"><p className="exposure-note">A new address for each payer stops payers from linking their payments to each other. Every address belongs to this wallet and pays into the same balance; earlier addresses keep working.</p><button disabled={busy} onClick={()=>void newAddress()}>New receive address</button></div>}</div>
     {zone==='xmr'&&<SiloXmrRequests network={network} enabled={Boolean(receive)&&!needsBackup&&!recoveryOnly&&Boolean(wallet.current)} gated={(wallet.current as unknown as SiloRequestWallet|null)?.requestsGated?.()===true} busy={busy} checkedAt={lastCheckedAt} wallet={()=>wallet.current as unknown as SiloRequestWallet|null} create={createRequest} onWatching={setRequestsWatching}/>}
     {zone==='xmr'&&<SiloMovePrivate network={network} enabled={getXmrEnabled&&release.ready&&Boolean(reviewedOrigin)&&!needsBackup&&!recoveryOnly} busy={busy} fresh={exchangeAddress}/>}</>}
     <div id={`silo-${zone}-send`} className="silo-inset silo-send">
      {!draft?.attempted&&<h3 className="silo-send-heading">Send {asset}</h3>}
      {!draft&&needsBackup&&<p className="exposure-note" role="status">Sending opens once this wallet&apos;s backup is verified.</p>}{/* The form is replaced by its review; a draft is cancelled or sent before the inputs return. */}{!draft&&!needsBackup&&<div className="silo-fields"><label>Recipient<input value={recipient} onChange={event=>{setConfirmed(false);setRecipient(event.target.value);}} disabled={busy||Boolean(draft)} autoComplete="off" spellCheck={false}/></label>{zone==='xmr'&&<SiloContactAssist chain="xmr" value={recipient} disabled={busy||Boolean(draft)} onPick={address=>{setConfirmed(false);setRecipient(address);}}/>}<label className="silo-amount-input">Amount in {asset}<input value={amount} onChange={event=>{setConfirmed(false);setAmount(event.target.value);}} disabled={busy||Boolean(draft)} inputMode="decimal" enterKeyHint="done" data-amount-pad="" data-decimals={decimals} data-symbol={asset} autoComplete="off" placeholder="0.00"/></label>{siloInApp()&&zone==='xmr'&&beta&&<p className="silo-cap-line" role="status" data-over={overCap||undefined}>{overCap?`Over the beta limit of ${beta.caps.xmr} XMR`:`Up to ${beta.caps.xmr} XMR for one payment in the beta`}</p>}<button onClick={()=>void prepare()} disabled={busy||Boolean(draft)||!online||Boolean(syncError)||lastCheckedAt===null||overCap} {...siloWhy([overCap,`The beta limit is ${beta?.caps.xmr} XMR for one payment.`],[!online,'You are offline.'],[syncError,'The last sync did not finish. Sync again first.'],[busy,'One moment, still working.'],[lastCheckedAt===null,'Wait for the first sync to finish.'])}>Review transfer</button>{zone==='xmr'&&<SiloXmrFeeEstimate address={recipient} amount={amount} context={`${zone}:${network}:${node}:${epoch.current}:${lastCheckedAt??'unchecked'}`} enabled={Boolean(wallet.current)&&online&&!syncError&&!busy&&!working.current&&!recoveryOnly&&!needsBackup&&lastCheckedAt!==null} estimate={wallet.current?.estimateFee}/>}</div>}
      {draft?.attempted&&<div className="silo-review" role="status"><h3>{submission.title}</h3><p>{submission.text}</p>{submission.identifier&&<code className="exposure-address">{submission.identifier}</code>}</div>}
      {xmrMoneyAnimation.visible&&xmrMoney&&xmrMoney!=='error'&&<SiloMoneyAnimation kind="send" assets={['xmr']} phase={xmrMoney} onDismiss={xmrMoneyAnimation.dismiss}/>}
      {draft&&sent?<section className="silo-review silo-sent" aria-label="Saved payment submission"><div className="silo-sent-mark" aria-hidden="true"><span>{submission.checkedInclusion?<Check size={28} strokeWidth={2.8}/>:<ArrowUpRight size={28}/>}</span></div><h3>{submission.title}</h3><p><SiloHiddenAmount>{draft.review.amount} {draft.review.asset}</SiloHiddenAmount> · {draft.review.network} · network fee <SiloHiddenAmount>{draft.review.fee} {draft.review.asset}</SiloHiddenAmount></p><SiloAddressText address={draft.review.address}/><p className="exposure-note">A returned identifier does not prove arrival or block inclusion. New payments remain held pending reconciliation.</p></section>:draft&&<section className="silo-review" aria-label="Frozen transfer review"><h3>{draft.attempted?'Saved signed payment · outcome unresolved':'Review before sending'}</h3>{(()=>{const resolved=depositMetaFor(draft.review,depositScope);return resolved.kind==='bound'?<p role="note">This is the deposit for cross-chain conversion order {resolved.meta.orderId}. Sending it is reviewed and relayed directly from this wallet to the Monero network; Silo&apos;s own server never sees this transaction.</p>:resolved.kind==='unverifiable'?<p role="alert">This payment&apos;s deposit-order record could not be verified in this browser. Sending is held until it is recovered in the conversion panel.</p>:null;})()}<SiloReviewVisibilityNotice/><SiloBetaReviewLine beta={beta}/><div className="silo-review-amount"><span>You send</span><strong>{draft.review.amount} {draft.review.asset}</strong></div><SiloAddressText address={draft.review.address}/><dl className="silo-rows"><div><dt>Network</dt><dd>{draft.review.network}</dd></div><div><dt>Network fee</dt><dd>{draft.review.fee} {draft.review.asset}</dd></div><div><dt>Silo fee</dt><dd>None</dd></div>{nativeCosts&&<><div><dt>Total amount plus fee</dt><dd>{nativeCosts.total} XMR</dd></div><div><dt>Expected recipient amount</dt><dd>{nativeCosts.arrival} XMR</dd></div><div><dt>Wallet total after · estimated</dt><dd>{nativeCosts.balanceAfter}{nativeCosts.balanceAfter!=='Not checked'&&' XMR'}</dd></div></>}</dl>{nativeCosts&&<p className="exposure-note">{nativeCosts.note}</p>}<p className="exposure-note">Payments on {draft.review.network} are final and cannot be reversed.</p>{largeShare&&<label className="silo-new-recipient silo-reentry">This sends a large share of your available balance. Type the amount again to send it:<input value={reentry} onChange={event=>setReentry(event.target.value)} inputMode="decimal" enterKeyHint="done" data-amount-pad="" data-decimals={decimals} data-symbol={asset} autoComplete="off" disabled={busy} aria-label={`Type ${draft.review.amount} again`}/></label>}{knownRecipient!==true&&!swapBound&&<label className="silo-new-recipient"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={busy}/>New address: I checked every character of it.</label>}<div className="exposure-actions">{resendBlocked?<p role="alert">This payment was signed by the previous Zcash engine and its signed transaction could not be recovered from the backup, so it cannot be resent after the engine move. It stays held until the chain shows it confirmed, or provably expired (its own expiry height plus 100 blocks); then it can be released. No replacement is signed.</p>:null}<button className="silo-primary" disabled={!(confirmed||knownRecipient===true||swapBound)||(largeShare&&!amountReentered)||busy||Boolean(draft.failed)||resendBlocked} data-confirm="hold" {...siloWhy([!confirmed&&knownRecipient!==true&&!swapBound,'Check the address, then tick the box above.'],[largeShare&&!amountReentered,'Type the amount again first.'],[busy,'One moment, still working.'])} onClick={()=>void submit()}>{siloInApp()?'Hold to send':'Send'} {draft.review.amount} {draft.review.asset}</button><button disabled={busy||draft.attempted} onClick={()=>void discardReview()}>Cancel review</button></div></section>}
      {draft?.failed&&<div className="silo-review" role="alert"><p>{zone==='xmr'?'The cancelling payment spent one of this payment\'s own inputs and is at least 10 blocks deep, so this payment can never be included. Its funds are back in this wallet. Releasing the hold re-checks that state first; it relies on your node.':'According to the chain your node reports, every transaction of this payment is unmined and at least 100 blocks past its own expiry height, deeper than zcashd and Zebra will reorganise. Its funds were not spent. Releasing the hold re-checks that state first; it relies on that node and that reorganisation limit.'}</p><button disabled={busy} onClick={()=>void releasePayment()}>Release failed payment</button></div>}
      {zone==='xmr'&&draft?.attempted&&!draft.failed&&!sent&&paymentStatus?.status!=='pending'&&<details className="silo-review silo-cancel"><summary>Payment not arriving? Cancel it</summary><p>If the wallet reports this payment failed, or it is no longer in the network, you can cancel it: one of its own inputs is sent back to this wallet. Whichever is mined first wins and the other can never be, so the money cannot leave twice. A small network fee applies. The hold is released after the cancelling payment has 10 confirmations.</p><label><input type="checkbox" checked={cancelConfirmed} onChange={event=>setCancelConfirmed(event.target.checked)} disabled={busy||!hydrated}/>Cancel this payment and return its funds to this wallet.</label><button disabled={busy||!cancelConfirmed} onClick={()=>void cancelPayment()}>Cancel payment</button></details>}
      {draft?.attempted&&!draft.failed&&!sent&&<p>Payment journal retained. Only the exact same signed payment may be retried; {zone==='xmr'?'Confirmations are checked automatically while this wallet stays open.':'Use Sync and save to check local confirmations before another payment.'}</p>}
      {zone==='xmr'&&paymentStatus&&<><SiloXmrConfirmations direction="out" confirmations={submission.confirmations} target={paymentStatus.target} txid={submission.identifier??undefined}/><p className="exposure-note">Based on your node and local wallet scan. A connection failure is not proof that payment failed. Locking pauses checks; unlock and sync to continue.</p></>}
      {receipt&&<p role="status">{receiptConfirmed?'Local confirmation check':receiptKind==='cancellation'?'Cancellation submitted · the original payment may still confirm first':'Submitted identifier · confirmation not checked'}<code className="exposure-address">{receipt}</code></p>}
     </div>
    </div>
    <div className="silo-wallet-col">
     <div className="silo-inset">
      {zone==='xmr'&&!concealed&&(pendingIncoming.length>0||pendingOutgoing.length>0)&&<div className="silo-confirms-list">{pendingIncoming.map(row=><SiloXmrConfirmations key={row.id} direction="in" confirmations={row.confirmations} txid={row.id} minedHeight={row.height} label={`Arriving: ${siloUnits(row.incoming,decimals)} XMR`}/>)}{pendingOutgoing.map(row=><SiloXmrConfirmations key={row.id} direction="out" confirmations={row.confirmations} txid={row.id} minedHeight={row.height} label={`Sending: ${siloUnits(row.outgoing,decimals)} XMR`}/>)}</div>}
      <p role="status">{syncError??(syncing&&balance===null?(longSync?'Still syncing. The first sync in a new browser can take a few minutes. Your balance will appear when it finishes.':'Syncing your wallet. Your balance will appear in a few seconds.'):lastCheckedAt?`Last successful local check: ${siloWhen(lastCheckedAt)}`:'This wallet has not been checked in this session.')}</p><dl className="silo-balance"><div><dt>Total balance</dt><dd data-state={balance===null?'unchecked':undefined}><SiloHiddenAmount>{balance===null?(syncing?'…':'Not checked'):`${siloUnits(balance,decimals)} ${asset}`}</SiloHiddenAmount></dd>{coverage!=='not checked'&&<dd>{coverage}</dd>}</div><div><dt>Available to spend</dt><dd data-state={spendable===null?'unchecked':undefined}><SiloHiddenAmount>{spendable===null?(syncing?'…':'Not checked'):`${siloUnits(spendable,decimals)} ${asset}`}</SiloHiddenAmount></dd></div>{pendingAmount!==null&&pendingAmount!=='0'&&<div><dt>Still confirming</dt><dd><SiloHiddenAmount>{siloUnits(pendingAmount,decimals)} {asset}</SiloHiddenAmount></dd></div>}</dl>{!concealed&&lockedSentence&&<p className="exposure-note" role="status">{lockedSentence}</p>}
      {!concealed&&balance!==null&&spendable!==null&&<div className="silo-balance-bar" aria-hidden="true"><span style={{flex:`${spendableShare} 1 0`}}/>{spendableShare<100&&<span style={{flex:`${100-spendableShare} 1 0`}}/>}</div>}
      {zone==='zec'&&pools&&<dl className="silo-disclosure"><dt>Orchard · legacy shielded balance</dt><dd><SiloHiddenAmount>{siloUnits(pools.orchard.amount,8)} ZEC · spendable {siloUnits(pools.orchard.unlocked,8)}</SiloHiddenAmount></dd><dt>Ironwood · current shielded balance</dt><dd><SiloHiddenAmount>{siloUnits(pools.ironwood.amount,8)} ZEC · spendable {siloUnits(pools.ironwood.unlocked,8)}</SiloHiddenAmount></dd></dl>}
      <nav className="silo-zone-actions" aria-label={`${name} actions`}><a href={`#silo-${zone}-receive`} onClick={event=>{event.preventDefault();document.getElementById(`silo-${zone}-receive`)?.scrollIntoView({behavior:'smooth',block:'start'});}}><ArrowDownLeft size={18} aria-hidden="true"/>Receive</a>{zone==='xmr'&&<a href="#silo-xmr-request" onClick={event=>{event.preventDefault();document.getElementById('silo-xmr-request')?.scrollIntoView({behavior:'smooth',block:'start'});}}><Link2 size={18} aria-hidden="true"/>Request</a>}<a href={`#silo-${zone}-send`} onClick={event=>{event.preventDefault();document.getElementById(`silo-${zone}-send`)?.scrollIntoView({behavior:'smooth',block:'start'});}}><ArrowUpRight size={18} aria-hidden="true"/>Send</a><a href={`#silo-${zone}-activity`} onClick={event=>{event.preventDefault();document.getElementById(`silo-${zone}-activity`)?.scrollIntoView({behavior:'smooth',block:'start'});}}><History size={18} aria-hidden="true"/>Activity</a></nav>
     </div>
     <section id={`silo-${zone}-activity`} className="silo-inset silo-history" aria-label={`${name} activity`}><h3>Activity<small className="silo-zone-network">{history?.coverage??'not checked'}</small></h3>
      {history?history.rows.length?<ul className="silo-tx-list">{history.rows.map(row=>{const kind=row.selfTransfer?'self':row.balanceDelta!==null?'delta':row.outgoing!==null&&row.outgoing!=='0'?'out':'in';const value=row.selfTransfer?`−${siloUnits(row.fee,decimals)}`:row.balanceDelta!==null?`${row.balanceDelta.startsWith('-')?'−':'+'}${siloUnits(row.balanceDelta.replace(/^-/,''),decimals)}`:kind==='out'?`−${siloUnits(row.outgoing,decimals)}`:`+${siloUnits(row.incoming,decimals)}`;const reportedFailure=row.status==='reported-failed'||row.status==='expired';return <li key={row.id} className="silo-tx" data-kind={kind} data-status={row.status}><span className="silo-tx-icon" aria-hidden="true">{reportedFailure?<CircleAlert size={18}/>:kind==='in'?<ArrowDownLeft size={18}/>:kind==='out'?<ArrowUpRight size={18}/>:<Repeat size={17}/>}</span><span className="silo-tx-main"><strong>{row.status==='reported-failed'?'Reported failed · outcome unresolved':row.status==='expired'?'Reported expired · recovery may still be held':kind==='delta'?'Account balance change':kind==='self'?'Moved within this wallet':kind==='in'?'Received':'Sent'}</strong><small>{row.status} · {row.confirmations??'not checked'} confirmations</small><details><summary>Details</summary><code className="exposure-address">{row.id}</code><p>{row.status} · confirmations {row.confirmations??'not checked'} · height {row.height??'unmined'}</p>{row.incoming!==null&&!row.selfTransfer&&<p><SiloHiddenAmount>Incoming: {siloUnits(row.incoming,decimals)} {asset}</SiloHiddenAmount></p>}{row.selfTransfer?<p><SiloHiddenAmount>Transfer within this wallet{row.outgoing!=='0'&&row.outgoing!==null?` · ${siloUnits(row.outgoing,decimals)} ${asset} moved to your own address`:''}. Only the network fee left the wallet.</SiloHiddenAmount></p>:row.outgoing!==null&&<p><SiloHiddenAmount>Outgoing: {siloUnits(row.outgoing,decimals)} {asset}</SiloHiddenAmount></p>}{row.balanceDelta!==null&&<p><SiloHiddenAmount>Account balance change: {row.balanceDelta.startsWith('-')?'-':''}{siloUnits(row.balanceDelta.replace(/^-/,'') ,decimals)} {asset}</SiloHiddenAmount></p>}<p><SiloHiddenAmount>Transaction network fee: {siloUnits(row.fee,decimals)} {asset}</SiloHiddenAmount></p></details></span><span className="silo-tx-amount"><SiloHiddenAmount>{value}</SiloHiddenAmount></span></li>;})}</ul>:<p className="silo-empty">No local transactions found in this scan.</p>:<p className="silo-empty">History is not checked. Sync the wallet to load it.</p>}
      <p className="exposure-note">Updates with Sync and save. Latest 50 local wallet records. Status reflects this node and scan, not an independent chain proof.</p>{zone==='zec'&&<p className="exposure-note">Zcash account balance changes can include fees and transfers within this wallet. They are not the original incoming or outgoing amount. An expired history status does not release a payment hold.</p>}
     </section>
    </div>
   </div>}
   {migrated?<p className="exposure-note">This Zcash backup was updated for the current wallet engine, retaining its phrase, birthday, account and receive address. The original encrypted backup is archived unchanged in this browser. Export a new encrypted backup now.</p>:null}
   <div className="silo-tools"><p className="exposure-note" role="status">{backupStatus?<>{backupStatus.exportInitiatedAt===null&&backupStatus.checkedAt===null?'No recorded backup event':backupStatus.current?'This encrypted file version':'Previous encrypted file version'} · Download initiated: {backupStatus.exportInitiatedAt!==null?siloWhen(backupStatus.exportInitiatedAt):'not recorded'} · Local recovery check: {backupStatus.checkedAt!==null?siloWhen(backupStatus.checkedAt):'not recorded'}. Download completion and recovery on another device are not verified.</>:'Backup event dates are not checked. Keep your exported encrypted backup.'}</p><p className="exposure-note silo-saved" data-state={saved?'ok':undefined}>{saved?'Encrypted local backup saved. Export it and verify recovery on another device before relying on it.':'Encrypted recovery backup is not saved.'}{cacheOmitted&&' The scan cache exceeded the local storage bound, so only recovery material and any pending payment were saved; the next unlock rescans from the wallet birthday.'}</p>
    <div className="exposure-actions">{!recoveryOnly&&<button onClick={()=>void sync()} disabled={busy||!online}><RefreshCw size={17} aria-hidden="true"/>Sync and save</button>}<button onClick={()=>void exportBackup()} disabled={busy}><Download size={17} aria-hidden="true"/>{zone==='xmr'&&backupParts&&backupParts.registered.length>1?'Export combined backup':'Export encrypted backup'}</button>{zone==='xmr'&&<p className="exposure-note">Export encrypted backup saves Monero alone unless your Solana wallet is open too. Open both wallets, then export once to get one combined file.</p>}<SiloBackupExportStatus lastExport={lastExport} saveLink={saveLink} onSaved={()=>setSaveLink(null)} onNativeResult={(result,download)=>{const pending=pendingNativeExport.current;if(!pending||!siloSaveReceiptApplies(pending,{exportId:download.exportId,epoch:epoch.current}))return;if(result.status!=='saved'){setError(siloNativeSaveMessage(result));return;}pendingNativeExport.current=null;setExported(true);setLastExport(pending.exported);setError('');}}/><button onClick={()=>void lock()}><LockKeyhole size={17} aria-hidden="true"/>Lock and clear</button></div></div>
   <div className="silo-more">
    <details className="silo-review silo-verify"><summary>Verify a backup</summary><p>Checks that a backup opens with its passphrase and holds this wallet&apos;s recovery phrase, so you know it will restore this wallet. The phrase is never shown, no node is contacted and nothing is changed.</p><label>Passphrase of the backup<SiloSecretField name="silo-verify-passphrase" value={verifyPassphrase} onChange={event=>setVerifyPassphrase(event.target.value)} autoComplete="current-password" disabled={busy}/></label><div className="exposure-actions"><button disabled={busy||verifyPassphrase.length<12} {...siloWhy([!busy&&verifyPassphrase.length<12,'Type the passphrase of the backup first.'])} onClick={()=>void verifyBackup()}>Verify this browser&apos;s copy</button></div><SiloFileThenPassphrase name="silo-verify-file" chooseLabel="Verify an exported file" actionLabel="Check this backup" busy={busy} onChosen={()=>setVerifyResult(null)} onSubmit={(file,typed)=>verifyFile(file,typed)}/>{verifyResult&&<p role="status" className={verifyResult.ok?'silo-verify-ok':'silo-verify-fail'}>{verifyResult.text}</p>}</details>
    <div className="silo-review"><h3>Recovery phrase</h3><p>Anyone with this phrase can spend your funds. Viewing it exposes it to this browser and any hostile code running here. Never send it to Grainpad or support.</p><label><input type="checkbox" checked={showRecovery} onChange={event=>{setShowRecovery(event.target.checked);if(!event.target.checked)setRecovery('');}} disabled={!hydrated}/>I want to view my local recovery phrase.</label>{showRecovery&&<><button disabled={busy} onClick={()=>void reveal()}>Reveal locally</button>{recovery&&<><code className="exposure-address">{recovery}</code>{quiz&&<button onClick={()=>setRecovery('')}>I wrote it down. Hide it</button>}</>}{quiz&&!recovery&&<div className="silo-fields silo-quiz"><p>Type these words from what you wrote down.</p><label>Word {quiz.first+1}<input value={quizAnswer.first} onChange={event=>setQuizAnswer(answer=>({...answer,first:event.target.value}))} autoComplete="off" spellCheck={false} disabled={busy}/></label><label>Word {quiz.second+1}<input value={quizAnswer.second} onChange={event=>setQuizAnswer(answer=>({...answer,second:event.target.value}))} autoComplete="off" spellCheck={false} disabled={busy}/></label><button disabled={busy||!quizAnswer.first||!quizAnswer.second} onClick={()=>void checkQuiz()}>Check words</button></div>}</>}</div>
    {privacy}
   </div>
  </>}
  {capabilityProblem&&<p role="alert">{capabilityProblem}</p>}{!receive&&receipt&&<p role="status">{receipt}</p>}{busy&&siloInApp()&&<p role="status" className="silo-busy">{syncing?'Syncing Monero…':'Working on this phone…'}</p>}{busy&&!siloInApp()&&<p role="status" className="silo-busy">{syncing?'':'Working locally. Synchronization and proofs can take time. '}Lock reloads this wallet page to stop its workers. It also locks the other native zone. Keep your encrypted recovery backup.</p>}{error&&<p role="alert" className="exposure-error"><SiloFaultText text={error}/></p>}
 </section>;
}
