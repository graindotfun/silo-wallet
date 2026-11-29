// The browser engine of the USDC <-> XMR TEST swap: one user, one device. It owns the user's test wallet and swap records (secrets
// stay on this device, in the host's encrypted store; the server only relays maker calls and never sees a key or a record), and
// runs the shared Silo drivers (atomic-driver for XMR -> USDC, atomic-reverse-driver for USDC -> XMR) with the token flows.
// Every swap resumes from its stored record after a reload: the record is saved before anything that depends on it is sent.
import * as aliceUsdc from '../silo/atomic-swap/alice-usdc-flow.mjs';
import * as bobUsdc from '../silo/atomic-swap/bob-usdc-flow.mjs';
import { createAtomicDriver, PUBLIC_RPC } from '../silo/atomic-driver.mjs';
import { createReverseDriver } from '../silo/atomic-reverse-driver.mjs';
import { tokenNetwork, ata, usdcText } from '../silo/atomic-swap/token-swap.mjs';
import { newTestWallet, checkTestWallet, testWalletSigner } from './test-wallet.mjs';
import { assertStagenetNode, openTestXmrWallet, createJointWatchPool, sweepJoint, txConfirmations } from './xmr-stagenet.mjs';

export const SWAP_POLL_MS = 20000;

/** Runs fn so that it never overlaps itself. A call during a run is not dropped: it asks for exactly one more run right after
 * (any number of such calls collapse into that one), so a tab that comes back or a refund press never waits for the next timer,
 * and no step can be signed or sent twice by two passes at once. Every caller gets the promise of the run that covers its call. */
export function singleFlight(fn, enabled = () => true) {
  let running = null, again = false;
  return function run() {
    if (!enabled()) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      try { do { again = false; await fn(); } while (again && enabled()); } finally { running = null; }
    })();
    return running;
  };
}
export const LOCK_SOL_LAMPORTS = 6_000_000;      // devnet SOL a USDC -> XMR lock needs: fees and the refundable escrow deposit (about 0.005)
const XMR_FEE_MARGIN = 100_000_000n;             // 0.0001 XMR above the amount for the Monero fee
const NETWORK = 'devnet';
const FINAL = new Set(['done', 'rejected']);
const isUsdcRecord = (r) => r?.kind === aliceUsdc.RECORD_KIND || r?.kind === bobUsdc.REVERSE_RECORD_KIND;
export const swapActive = (r) => isUsdcRecord(r) && !FINAL.has(r.status);
export const directionOf = (r) => (r.kind === bobUsdc.REVERSE_RECORD_KIND ? 'usdc-xmr' : 'xmr-usdc');
const xmrText = (atomic) => { const v = BigInt(atomic), w = v / 1_000_000_000_000n, f = (v % 1_000_000_000_000n).toString().padStart(12, '0').replace(/0+$/, ''); return f ? `${w}.${f}` : `${w}`; };
export { usdcText, xmrText };
/** The user's own requests on a record survive a save of an older copy (a pass that started before the request). */
/** A registration is never lost: a copy without the escrow (pda) never replaces one that has it. A pass that ticked a 'quoted'
 * record while start() saved its registration returns the older copy; written back, it dropped the registration and the swap
 * expired without its lock (review of #826, 24 Nov). The newer, registered record wins; user requests still merge below. */
export const keepRegistration = (prev, next) => (prev?.pda && !next.pda && prev.swapId === next.swapId ? { ...prev, userRefundRequested: prev.userRefundRequested || next.userRefundRequested || undefined } : next);
export const keepUserRequests = (prev, next) => (prev?.userRefundRequested && !next.userRefundRequested ? { ...next, userRefundRequested: true } : next);

/**
 * deps = { store: { get(key), set(key, value) } (encrypted by the host), post(action, body) -> maker relay JSON, loadSdk() -> monero-ts,
 *   xmrUri (same-origin stagenet daemon proxy), publicRpc?, fetcher?, now? }
 */
export function createSwapEngine({ store, post, loadSdk, xmrUri, publicRpc = PUBLIC_RPC.devnet, fetcher = (...a) => fetch(...a), now = () => Date.now() }) {
  const net = tokenNetwork(NETWORK);
  let wallet = null, records = new Map(), journal = {}, xmrWallet = null, sdkP = null;
  const listeners = new Set(), views = new Map();
  const emit = () => { for (const fn of listeners) { try { fn(); } catch { /* a listener never stops the engine */ } } };
  const sdk = () => (sdkP ??= loadSdk().catch((e) => { sdkP = null; throw e; }));
  let xmrOpening = null;
  // What the Monero side is doing, so a page can tell a sync in progress from a failure: idle | syncing | ready | error.
  let xmrState = { phase: 'idle', error: null, at: 0 };
  const setXmrState = (phase, error = null) => { xmrState = { phase, error, at: now() }; emit(); };
  const xmr = async () => xmrWallet ?? (xmrOpening ??= (async () => {
    try { xmrWallet = await openTestXmrWallet({ sdk: await sdk(), uri: xmrUri, wallet, cache: await store.get('xmrCache'), saveCache: (c) => store.set('xmrCache', c) }); return xmrWallet; }
    finally { xmrOpening = null; }
  })());
  const pool = createJointWatchPool({ sdk, uri: xmrUri });

  let stopped = false;                             // see stop() below
  const STOPPED = 'engine-stopped';
  async function persist() { await store.set('records', [...records.values()]); }
  async function saveRecord(record) {
    if (stopped) throw new Error(STOPPED);
    let r = record;
    // H6: a payment that may have gone out stays "attempted" whatever an older copy of the record says.
    if (journal[r.swapId]?.attemptedAt && !r.fundingAttempted) r = { ...r, fundingAttempted: true };
    r = sticky(r);
    records.set(r.swapId, r); await persist(); emit(); return r;
  }
  // "Take my USDC back" is sticky: a pass that was already running when the user asked saves a copy made before the request, and must
  // not erase it (found in the drain run of 24 Nov: the request vanished and the refund never went out).
  const sticky = (r) => keepUserRequests(records.get(r.swapId), keepRegistration(records.get(r.swapId), r));
  async function saveJournal() { await store.set('journal', journal); }

  async function rpc(method, params) {
    const response = await fetcher(publicRpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15000) });
    const json = await response.json(); if (json.error) throw new Error(String(json.error.message ?? 'rpc-error')); return json.result;
  }

  const common = {
    saveRecord,
    records: () => [...records.values()],
    daemonHeight: async () => (await assertStagenetNode(xmrUri, fetcher)).height,
    sweepRecovery: async (keys) => sweepJoint({ sdk: await sdk(), uri: xmrUri, keys, to: wallet.xmr.address }),
    sweepConfirmations: (txids) => txConfirmations(xmrUri, txids, fetcher),
  };
  // XMR -> USDC: the user's own XMR payment to the joint address, from the test wallet, recorded before and after it is relayed.
  const aliceBridge = {
    ...common,
    async lockStatus({ address }) {
      const entry = Object.values(journal).find((j) => j.address === address);
      if (!entry?.txid) return { found: false };
      const st = await (await xmr()).txStatus(entry.txid);
      return st && !st.failed ? { found: true, txid: entry.txid, confirmations: st.confirmations, height: st.height ?? undefined } : { found: false };
    },
    async prepareLock({ address, amountAtomic, swapId, expiresAt }) {
      if (journal[swapId]?.attemptedAt) return;                                  // never pay twice
      if (now() >= expiresAt) throw new Error('The time to send the XMR has passed.');
      // Open and sync BEFORE the attempt is recorded: a first sync takes minutes, and a page that closes or locks during it has
      // sent nothing, so the swap must not be left marked as "may have paid" (run of 24 Nov). Checks repeat after the wait.
      const w = await xmr(); await w.sync();
      if (stopped) throw new Error(STOPPED);
      if (journal[swapId]?.attemptedAt) return;
      if (now() >= expiresAt) throw new Error('The time to send the XMR has passed.');
      journal[swapId] = { address, amountAtomic, attemptedAt: now() }; await saveJournal();
      const r = records.get(swapId); if (r) await saveRecord({ ...r, fundingAttempted: true });
      if (stopped) throw new Error(STOPPED);                                     // locked while the attempt was being saved
      const txid = await w.pay(address, amountAtomic);
      journal[swapId] = { ...journal[swapId], txid }; await saveJournal(); emit();
    },
  };
  // USDC -> XMR: the user's own view-only scan of the joint address (U2) and the sweep to the test wallet.
  const reverseBridge = { ...common, watchJoint: (keys) => pool.scan(keys), cancelScan: (keys) => pool.cancel(keys), releaseScan: (keys) => pool.release(keys) };

  // stop(): once the page or panel that owns this engine goes away (Silo locks, the bridge changes, the panel unmounts), nothing of
  // it may sign, send, call the maker or write a record again, not even from a pass that was already running: a second engine on
  // the same store would otherwise race it (two intent maps: a stale ready next to a fresh refund, rule H1).
  const guard = (fn) => (...args) => { if (stopped) throw new Error(STOPPED); return fn(...args); };
  const guardAll = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'function' ? guard(v) : v]));
  let alice = null, bob = null;
  const drivers = () => {
    alice ??= createAtomicDriver({ flow: aliceUsdc, post: guard(post), bridge: guardAll(aliceBridge), network: NETWORK, now, fetcher, publicRpc });
    bob ??= createReverseDriver({ flow: bobUsdc, post: guard(post), bridge: guardAll(reverseBridge), sign: guard(testWalletSigner(wallet)), network: NETWORK, now, fetcher, publicRpc });
    return { alice, bob };
  };

  async function init() {
    const stored = await store.get('wallet');
    if (stored) wallet = checkTestWallet(stored);
    else {
      wallet = newTestWallet();
      // The test wallet's Monero birthday: the current stagenet height, so its first scan is short.
      try { wallet.xmr.restoreHeight = await common.daemonHeight(); } catch { wallet.xmr.restoreHeight = 0; }
      await store.set('wallet', wallet);
    }
    for (const r of (await store.get('records')) ?? []) if (isUsdcRecord(r)) records.set(r.swapId, r);
    journal = (await store.get('journal')) ?? {};
    emit();
    return publicWallet();
  }
  const publicWallet = () => ({ solana: wallet.sol.address, monero: wallet.xmr.address, usdcAccount: ata(wallet.sol.address, net.mintKey).toBase58(), mint: net.mint });

  /**
   * The three balances, read in parallel; `onPart({sol}|{usdc}|{xmr}|{xmrError})` is called as each one is ready, so the Solana side never
   * waits for the Monero sync (a first sync in a new browser takes minutes). Resolves with all of them. A failed read is null plus, for
   * Monero, xmrError; xmrStatus() says whether Monero is still syncing or failed.
   * @param {(part: Record<string, unknown>) => void} [onPart]
   */
  async function balances(onPart = () => {}) {
    const out = { sol: null, usdc: null, xmr: null };
    const part = (p) => { Object.assign(out, p); try { onPart(p); } catch { /* a listener never stops the read */ } };
    const sol = rpc('getBalance', [wallet.sol.address, { commitment: 'confirmed' }]).then((r) => part({ sol: r?.value ?? 0 }), () => part({ sol: null, solError: true }));
    const usdc = rpc('getTokenAccountBalance', [publicWallet().usdcAccount, { commitment: 'confirmed' }])
      .then((r) => part({ usdc: r?.value?.amount ?? '0' }), (e) => part(/could not find account|Invalid param/i.test(String(e?.message)) ? { usdc: '0' } : { usdc: null, usdcError: true }));
    const mon = (async () => {
      if (xmrState.phase !== 'ready') setXmrState('syncing');
      try { const b = await (await xmr()).balance(); setXmrState('ready'); part({ xmr: b }); }
      catch (e) { const m = String(e?.message ?? e); setXmrState('error', m); part({ xmr: null, xmrError: m }); }
    })();
    await Promise.all([sol, usdc, mon]);
    return out;
  }

  /** A quote for `xmr` XMR in `direction`, checked against the pinned mint before it is shown. */
  async function quote(direction, xmrAmount) {
    if (stopped) throw new Error(STOPPED);
    if (!['usdc-xmr', 'xmr-usdc'].includes(direction)) throw new Error('Unknown direction.');
    const q = await post(direction === 'usdc-xmr' ? 'rev-quote' : 'quote', { asset: 'usdc', xmr: xmrAmount });
    if (q?.asset !== 'usdc' || q?.mint !== net.mint) throw new Error('The offer is not for the test USDC this page uses.');
    return { ...q, direction };
  }

  /**
   * Refuses to start a swap the wallet cannot pay for, before anything is signed or registered (found on the public site, 24 Nov:
   * an empty wallet confirmed a USDC lock that devnet dropped with InvalidAccountForFee). USDC -> XMR needs the USDC and the SOL for
   * fees plus the refundable escrow deposit; XMR -> USDC needs the XMR spendable now, plus the Monero fee.
   */
  async function assertFunded(q) {
    const refuse = (m) => { throw Object.assign(new Error(m), { userFacing: true }); };
    if (q.direction === 'usdc-xmr') {
      const sol = (await rpc('getBalance', [wallet.sol.address, { commitment: 'confirmed' }]))?.value ?? 0;
      let usdc = 0n; try { usdc = BigInt((await rpc('getTokenAccountBalance', [publicWallet().usdcAccount, { commitment: 'confirmed' }]))?.value?.amount ?? '0'); } catch { usdc = 0n; }
      if (usdc < BigInt(q.amount)) refuse(`Not enough test USDC: this swap locks ${usdcText(q.amount)} USDC and your test wallet has ${usdcText(String(usdc))}. Use "Get test funds" first.`);
      if (sol < LOCK_SOL_LAMPORTS) refuse(`Not enough devnet SOL for the fees and the refundable deposit: about ${LOCK_SOL_LAMPORTS / 1e9} SOL is needed, your test wallet has ${(sol / 1e9).toFixed(4)}.`);
    } else {
      const b = await (await xmr()).balance();
      if (BigInt(b.unlocked) < BigInt(q.xmrAtomic) + XMR_FEE_MARGIN) refuse(`Not enough spendable test XMR: this swap sends ${xmrText(q.xmrAtomic)} XMR plus a small fee, and ${xmrText(b.unlocked)} is spendable now. New XMR becomes spendable after 10 confirmations (about 20 minutes).`);
    }
  }

  /** Starts one swap from an accepted quote. Its record is saved before the maker hears about it. */
  async function start(q) {
    if (stopped) throw new Error(STOPPED);
    await assertFunded(q);
    const { alice, bob } = drivers();
    if (q.direction === 'usdc-xmr') { const r = await bob.start({ quote: q, owner: wallet.sol.address }); return r.swapId; }
    const r = await alice.start({ quote: q, claimer: wallet.sol.address }); return r.swapId;
  }

  /** One pass over every active swap. Called on a timer, right after a reload and when the tab comes back; see singleFlight. */
  const tickAll = singleFlight(() => pass(), () => Boolean(wallet) && !stopped);
  async function pass() {
    const { alice, bob } = drivers();
    for (const r of [...records.values()].filter(swapActive)) {
      if (stopped) return;
      try {
        const v = directionOf(r) === 'usdc-xmr' ? await bob.tick(records.get(r.swapId)) : await alice.tick(records.get(r.swapId));
        if (stopped) return;
        if (v.record) records.set(v.record.swapId, sticky(v.record));
        views.set(r.swapId, { ...v, record: undefined, at: now() });
      } catch (e) { views.set(r.swapId, { phase: 'retrying', notice: 'Checking the networks. This retries by itself.', error: String(e?.message ?? e), at: now() }); }
      emit();
    }
  }

  /** "Take my USDC back": honoured by the driver only while the escrow is not ready and no ready was ever signed. */
  async function requestRefund(swapId) {
    if (stopped) throw new Error(STOPPED);
    const r = records.get(swapId);
    if (!r || directionOf(r) !== 'usdc-xmr' || !swapActive(r)) throw new Error('This swap cannot be refunded from here.');
    await saveRecord({ ...r, userRefundRequested: true });
    void tickAll();
  }

  /** Asks the test faucet for test USDC, a little devnet SOL and a little stagenet XMR. */
  const faucet = () => post('faucet', { solana: wallet.sol.address, monero: wallet.xmr.address });

  /** Everything needed to restore on another device: the test wallet and every swap record (they hold this swap's secrets). */
  const exportBackup = () => ({ kind: 'usdc-xmr-test-backup-v1', exportedAt: new Date(now()).toISOString(), wallet, records: [...records.values()], journal });
  async function importBackup(b) {
    if (b?.kind !== 'usdc-xmr-test-backup-v1') throw new Error('Not a test swap backup file.');
    const w = checkTestWallet(b.wallet);
    if (wallet && wallet.sol.address !== w.sol.address && [...records.values()].some(swapActive)) throw new Error('This device has swaps in progress with another test wallet.');
    wallet = w; await store.set('wallet', w); alice = bob = null; xmrWallet = null;
    for (const r of b.records ?? []) if (isUsdcRecord(r) && (!records.has(r.swapId) || records.get(r.swapId).status === 'quoted')) records.set(r.swapId, r);
    journal = { ...(b.journal ?? {}), ...journal }; await saveJournal(); await persist(); emit();
  }

  /** Stop for good: no new pass, and a running one stops before its next record, signature, maker call or save. */
  function stop() { stopped = true; }

  return Object.freeze({
    stop, stopped: () => stopped,
    init, balances, quote, start, xmrStatus: () => xmrState, tickAll, requestRefund, faucet, exportBackup, importBackup,
    wallet: () => (wallet ? publicWallet() : null),
    records: () => [...records.values()].sort((a, b) => b.createdAt - a.createdAt),
    view: (swapId) => views.get(swapId) ?? null,
    journalOf: (swapId) => (journal[swapId] ? { txid: journal[swapId].txid ?? null } : null),
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  });
}
