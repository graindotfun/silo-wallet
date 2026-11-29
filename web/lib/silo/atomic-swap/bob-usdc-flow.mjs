// User side of USDC -> XMR (the user is the refunder: it locks USDC), browser-safe. The token twin of bob-flow.mjs with the same
// rules (U1-U5): fresh per-swap secrets (b, the shared view key v), the maker's registration checked before anything is signed,
// three wallet-signed steps with exact layouts (token-refunder-tx.mjs, checked again inside the keyring), decisions from
// reverse-core.userNext, and the Monero keys that sweep the XMR once the maker's claim reveals a. The amount is USDC base units
// (decimal string); the cores compare it through coreView(). The mint and program are pinned per network (token-swap.mjs).
import { Buffer } from 'buffer';
import { randomScalar, pub, addPoints, addScalars, moneroAddress, fromLE, toLE, hex, unhex, proveShare, verifyShare } from './keys.mjs';
import { MARGIN } from './swap-core.mjs';
import { userNext, REV_T0_LEAD, REV_CLAIM_WINDOW, REV_LEAD_SLACK } from './reverse-core.mjs';
import { tokenNetwork, decodeTokenSwap, coreView, matchRevealedToken, matchTokenLock, USDC_MAX_LOCK_BASE } from './token-swap.mjs';
import { buildUsdcRefunderTx, usdcSwapPda } from './token-refunder-tx.mjs';

export const USDC_REVERSE_RECORD_KIND = 'silo-atomic-usdc-xmr-v1';
export const REVERSE_RECORD_KIND = USDC_REVERSE_RECORD_KIND;   // atomic-reverse-driver.mjs runs only records of its flow's kind
const xmrNet = (r) => (r.network === 'mainnet' ? 'mainnet' : 'stagenet');
const baseUnits = (s) => (typeof s === 'string' && /^[1-9][0-9]{0,15}$/.test(s) ? Number(s) : NaN);

/** Step 1: fresh secrets for one swap. Persist the returned record BEFORE registering with the maker. */
export function newReverseRecord({ owner, quote, network }) {
  if (quote?.direction !== 'usdc-xmr' || quote?.asset !== 'usdc') throw new Error('not-a-usdc-xmr-quote');
  const net = tokenNetwork(network);
  if (quote.mint !== net.mint) throw new Error('quote-mint-not-pinned');
  const amount = baseUnits(quote.amount);
  if (!(Number.isSafeInteger(amount) && amount > 0 && amount <= USDC_MAX_LOCK_BASE)) throw new Error('amount-outside-limits');
  const b = randomScalar(), v = randomScalar(), swapId = unhex(quote.swapId);
  return { kind: USDC_REVERSE_RECORD_KIND, asset: 'usdc', network, createdAt: Date.now(), quote, owner, swapId: quote.swapId, mint: net.mint,
    b: hex(toLE(b)), B: hex(pub(b)), v: hex(toLE(v)), V: hex(pub(v)), proofB: proveShare(b, swapId, 1), status: 'quoted' };
}
/** What goes to the maker (never b). The private view key is shared by design: both sides watch the joint address. */
export const reverseRegisterRequest = (r) => ({ asset: 'usdc', quoteId: r.quote.quoteId, refunder: r.owner, B: r.B, proofB: r.proofB, v: r.v });

/** Step 2: accept the maker's registration only if it is self-consistent. `now` = the user's own clock (seconds). */
export function acceptMakerRegistration(r, m, now = Math.floor(Date.now() / 1000)) {
  const q = r.quote;
  if (!verifyShare(unhex(q.A), q.proofA, unhex(r.swapId), 0)) throw new Error('maker-share-proof-invalid');
  if (m.swapId !== r.swapId || m.claimer !== q.claimer || m.claimPoint !== q.A) throw new Error('terms-mismatch');
  if (m.claimer === r.owner) throw new Error('maker-is-this-wallet');
  if (m.amount !== q.amount || m.xmrAtomic !== q.xmrAtomic || (m.mint !== undefined && m.mint !== r.mint)) throw new Error('terms-mismatch');
  if (!(Number.isSafeInteger(m.t0) && Number.isSafeInteger(m.t1) && Math.abs(m.t0 - (now + REV_T0_LEAD)) <= REV_LEAD_SLACK && m.t1 - m.t0 === REV_CLAIM_WINDOW)) throw new Error('timelocks-outside-bounds');
  const joint = moneroAddress(addPoints(unhex(q.A), unhex(r.B)), unhex(r.V), xmrNet(r));
  if (joint !== m.jointAddress) throw new Error('joint-address-mismatch');
  const pda = usdcSwapPda(r.network, r.owner, unhex(r.swapId)).toBase58();
  if (m.pda !== pda) throw new Error('pda-mismatch');
  return { ...r, A: q.A, claimer: q.claimer, jointAddress: joint, pda, t0: m.t0, t1: m.t1, acceptedAt: now, status: 'registered' };
}

/**
 * Restore of an early backup: a record saved before the maker's registration came back (no pda) while the device that made it
 * went on and locked, and possibly finished (the maker claimed, or it refunded, and the escrow account is CLOSED). The lock
 * transaction in this record's own escrow history carries every term and its chain time, so the registration is rebuilt from
 * it whether or not the account still exists; the normal chain read then finds the outcome (claim -> sweep the XMR, refund ->
 * done) from the same history. The lock is accepted only at this record's PDA, from this owner, on the pinned program and mint,
 * with every term matching this record and its quote, and t0/t1 within the bounds a registration had to meet, measured against
 * the lock's CHAIN time (a skewed device clock does not matter). lockedAt is that chain time (the U1 "maker never sent" refund).
 * Returns null only when the history was read to its end with no lock and no account exists; throws chain-read-failed when the
 * answer cannot be trusted yet (retry), or a RESTORE_MISMATCH error.
 */
/** The errors that mean what was found does not belong to this record; any other error is a read failure (retry). */
export const RESTORE_MISMATCH = Object.freeze(['escrow-wrong-program', 'not-a-token-swap-account', 'maker-share-proof-invalid', 'maker-is-this-wallet', 'terms-mismatch', 'timelocks-outside-bounds']);
export async function recoverRegistrationFromChain(r, rpcCall, { maxPages = 5 } = {}) {
  if (r.pda) throw new Error('not-an-unregistered-record');
  const net = tokenNetwork(r.network), q = r.quote, program = net.programId;
  if (!verifyShare(unhex(q.A), q.proofA, unhex(r.swapId), 0)) throw new Error('maker-share-proof-invalid');
  if (q.claimer === r.owner) throw new Error('maker-is-this-wallet');
  const pda = usdcSwapPda(r.network, r.owner, unhex(r.swapId)).toBase58();
  // 1) The lock, from this escrow's history (survives the account closing). Oldest entries come last.
  let lock = null, mismatch = null, before, complete = false;
  for (let page = 0; page < maxPages && !lock; page++) {
    const rows = await rpcCall('getSignaturesForAddress', [pda, { limit: 1000, before, commitment: 'confirmed' }]);
    if (!Array.isArray(rows)) throw new Error('chain-read-failed');
    for (const row of rows) {
      if (row.err) continue;
      const tx = await rpcCall('getTransaction', [row.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]);
      if (!tx?.transaction?.message) throw new Error('chain-read-failed');          // listed but not readable yet: retry
      const t = matchTokenLock(tx.transaction.message, { pda, refunder: r.owner, programId: program, mint: net.mint });
      if (!t) continue;
      const termsOk = t.swapId === r.swapId && t.claimer === q.claimer && t.claimPoint === q.A && t.refundPoint === r.B && t.amount === String(baseUnits(q.amount));
      if (!termsOk) { mismatch ??= 'terms-mismatch'; continue; }
      lock = { ...t, sig: row.signature, blockTime: tx.blockTime }; break;
    }
    if (rows.length < 1000) { complete = true; break; }
    before = rows[rows.length - 1].signature;
  }
  // 2) The account, when it still exists: it must agree with the lock (or, with history lagging behind it, retry).
  const res = await rpcCall('getAccountInfo', [pda, { encoding: 'base64', commitment: 'confirmed' }]);
  if (!res || !Object.prototype.hasOwnProperty.call(res, 'value')) throw new Error('chain-read-failed');
  const v = res.value;
  if (v !== null) {
    if (v.owner !== program) throw new Error('escrow-wrong-program');
    const e = decodeTokenSwap(Buffer.from(v.data[0], 'base64'), true);
    if (e.refunder !== r.owner || e.claimer !== q.claimer || e.claimPoint !== q.A || e.refundPoint !== r.B || e.swapId !== r.swapId || e.mint !== r.mint || e.amount !== String(baseUnits(q.amount))) throw new Error('terms-mismatch');
    if (lock && (e.t0 !== lock.t0 || e.t1 !== lock.t1)) throw new Error('terms-mismatch');
    if (!lock) throw new Error('chain-read-failed');                                   // the account is there, its lock not yet in history
  }
  if (!lock) {
    if (mismatch) throw new Error(mismatch);
    if (!complete) throw new Error('chain-read-failed');                               // history not read to its end: never "nothing"
    return null;
  }
  if (!(Number.isSafeInteger(lock.blockTime) && Number.isSafeInteger(lock.t0) && Number.isSafeInteger(lock.t1) && lock.t1 - lock.t0 === REV_CLAIM_WINDOW
    && lock.t0 >= lock.blockTime && lock.t0 - lock.blockTime <= REV_T0_LEAD + REV_LEAD_SLACK)) throw new Error('timelocks-outside-bounds');
  const joint = moneroAddress(addPoints(unhex(q.A), unhex(r.B)), unhex(r.V), xmrNet(r));
  return { ...r, A: q.A, claimer: q.claimer, jointAddress: joint, pda, t0: lock.t0, t1: lock.t1, lockedAt: lock.blockTime, lockSig: r.lockSig ?? lock.sig, status: 'registered', registrationFromChain: true };
}

/** The record the keyring compares a signing request against (verifyUsdcRefunderTx). */
export function signingExpectation(kind, r) {
  if (kind === 'lock') return { kind, asset: 'usdc', swapId: r.swapId, claimer: r.claimer, claimPoint: r.A, refundPoint: r.B, amount: r.quote.amount, t0: r.t0, t1: r.t1 };
  if (kind === 'ready') return { kind, asset: 'usdc', swapId: r.swapId };
  if (kind === 'refund') return { kind, asset: 'usdc', swapId: r.swapId, secret: r.b };
  throw new Error('unknown-step');
}
/** Unsigned base64 transaction for one step. */
export function buildStepTx(kind, r, blockhash) {
  const f = kind === 'lock'
    ? { owner: r.owner, swapId: unhex(r.swapId), claimer: r.claimer, claimPoint: unhex(r.A), refundPoint: unhex(r.B), amount: r.quote.amount, t0: r.t0, t1: r.t1 }
    : kind === 'ready' ? { owner: r.owner, swapId: unhex(r.swapId) } : { owner: r.owner, swapId: unhex(r.swapId), secret: unhex(r.b) };
  return Buffer.from(buildUsdcRefunderTx(r.network, kind, f, blockhash).serialize()).toString('base64');
}

/** Same reading rules as bob-flow.readReverseChain (independent public RPC only; b leaves only on coherent finalized evidence). */
export async function readReverseChain(r, rpcCall, { maxPages = 20 } = {}) {
  const net = tokenNetwork(r.network), program = net.programId;
  const decode = (v) => (v && v.owner === program ? (() => { try { return coreView(decodeTokenSwap(Buffer.from(v.data[0], 'base64'), true), net); } catch { return null; } })() : null);
  let historyCursor = r.historyCursor ?? null;
  const slot = await rpcCall('getSlot', [{ commitment: 'confirmed' }]);
  const now = await rpcCall('getBlockTime', [slot]);
  if (!Number.isSafeInteger(now)) throw new Error('chain-time-unavailable');
  const acc = (await rpcCall('getAccountInfo', [r.pda, { encoding: 'base64', commitment: 'confirmed' }]))?.value ?? null;
  let pda = decode(acc), outcome = null, snapshot;
  const readyMayExist = Boolean(pda?.ready) || r.branch === 'ready' || Boolean(r.readyAttemptAt) || Boolean(r.readyAttempts?.length);
  if (pda && readyMayExist) {
    try {
      const fin = await rpcCall('getAccountInfo', [r.pda, { encoding: 'base64', commitment: 'finalized' }]);
      const X = fin?.context?.slot; let time = null, at = null;
      if (Number.isSafeInteger(X) && fin && Object.prototype.hasOwnProperty.call(fin, 'value')) {
        for (let k = 0; k < 8 && time === null; k++) { try { const t = await rpcCall('getBlockTime', [X - k]); if (Number.isSafeInteger(t)) { time = t; at = X - k; } } catch { /* skipped slot */ } }
        if (time !== null) snapshot = { slot: X, timeSlot: at, time, pda: decode(fin.value) };
      }
    } catch { snapshot = undefined; }
  }
  if (!pda) {
    let before = historyCursor ?? undefined;
    outer: for (let page = 0; page < maxPages; page++) {
      const rows = (await rpcCall('getSignaturesForAddress', [r.pda, { limit: 1000, before, commitment: 'confirmed' }])) ?? [];
      for (const row of rows) {
        if (row.err) continue;
        const tx = await rpcCall('getTransaction', [row.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]);
        if (!tx?.transaction?.message || tx.meta?.err) continue;
        const c = matchRevealedToken(tx.transaction.message, { pda: r.pda, which: 'claim_strict', expectedPoint: r.A, programId: program });
        if (c) { outcome = { kind: 'claimed', secret: hex(c), sig: row.signature }; break outer; }
        const f = matchRevealedToken(tx.transaction.message, { pda: r.pda, which: 'refund_strict', expectedPoint: r.B, programId: program });
        if (f) { outcome = { kind: 'refunded', secret: hex(f), sig: row.signature }; break outer; }
      }
      if (rows.length < 1000) { historyCursor = null; break; }
      before = rows[rows.length - 1].signature;
      historyCursor = before;
    }
    if (outcome) historyCursor = null;
  }
  const blockhash = (await rpcCall('getLatestBlockhash', [{ commitment: 'confirmed' }]))?.value?.blockhash;
  if (typeof blockhash !== 'string') throw new Error('chain-read-incomplete');
  return { now, pda, snapshot, readyMayExist, outcome, blockhash, historyCursor };
}

/** Observations -> next action (reverse-core.userNext), with the same finalized-snapshot rule for refunds as bob-flow. */
export function nextReverseAction(r, chain, xmr) {
  const amount = baseUnits(r.quote.amount);
  const decide = (pda, now = chain.now) => userNext({ now, pda, outcome: chain.outcome, solLockAttempted: !!r.lockAttemptAt, lockedAt: r.lockedAt ?? r.acceptedAt,
    xmr, xmrSwept: !!r.xmrSweptTxids, quoteExpiresAt: r.quote.expiresAt,
    terms: { A: r.A, B: r.B, claimer: r.claimer, refunder: r.owner, lamports: amount, t0: r.t0, t1: r.t1, xmrAtomic: r.quote.xmrAtomic,
      makerProofOk: !!r.quote.proofA && verifyShare(unhex(r.quote.A), r.quote.proofA, unhex(r.swapId), 0) } });
  const first = decide(chain.pda);
  if (first.action === 'refund' && chain.readyMayExist) {
    const sn = chain.snapshot;
    if (!sn || !sn.pda) return { action: 'wait', reason: 'await-finalized-escrow' };
    const p = sn.pda;
    if (!p.ready) return sn.time >= p.t0 + MARGIN ? { action: 'refund' } : { action: 'wait', reason: 'await-finalized-ready-resolution' };
    return decide(p, sn.time);
  }
  return first;
}

/** After the maker's claim reveals a: the full key of the joint address, to sweep into the user's own XMR wallet. */
export function sweepKeys(r, revealedA) {
  const a = fromLE(unhex(revealedA));
  if (hex(pub(a)) !== r.A) throw new Error('revealed-scalar-does-not-open-A');
  const spend = addScalars(a, fromLE(unhex(r.b)));
  const address = moneroAddress(pub(spend), unhex(r.V), xmrNet(r));
  if (address !== r.jointAddress) throw new Error('joint-key-mismatch');
  return { primaryAddress: address, privateSpendKey: hex(toLE(spend)), privateViewKey: r.v, restoreHeight: Math.max(0, (r.restoreHeight ?? 0) - 20) };
}
/** View-only keys for the user's own scan of the joint address (U2). */
export const watchKeys = (r) => ({ primaryAddress: r.jointAddress, privateViewKey: r.v, restoreHeight: Math.max(0, (r.restoreHeight ?? 0) - 20) });
