// User side of XMR -> USDC (the user is the claimer), browser-safe. The token twin of alice-flow.mjs with the same rules (H1-H7):
// fresh per-swap secrets, the maker's lock checked before any XMR moves, the claim signed only by a throwaway fee payer (never the
// user's wallet key), the USDC paid to the user's own token account, decisions from swap-core.aliceNext. The claim also creates the
// user's USDC account when it is missing, so the fee payer must cover that rent: the core sees the fee payer's balance NET of it,
// so no XMR is ever paid against a claim that could not be afforded (H2).
import { Keypair, PublicKey, Transaction, SystemProgram } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { randomScalar, pub, addPoints, addScalars, moneroAddress, fromLE, toLE, hex, unhex, proveShare, verifyShare } from './keys.mjs';
import { aliceNext, MARGIN, timelocksAcceptable, CLAIM_FEE as FEE } from './swap-core.mjs';
import { tokenNetwork, tokenSwapPda, tokenClaimIx, createAtaIdempotentIx, decodeTokenSwap, coreView, matchRevealedToken, ata, disc, ATA_PROGRAM_ID, ATA_RENT_LAMPORTS, USDC_MAX_LOCK_BASE } from './token-swap.mjs';

export const USDC_RECORD_KIND = 'silo-atomic-xmr-usdc-v1';
export const RECORD_KIND = USDC_RECORD_KIND;   // atomic-driver.mjs runs only records of its flow's kind
export { LOCK_MIN_LEAD } from './swap-core.mjs';
const baseUnits = (s) => (typeof s === 'string' && /^[1-9][0-9]{0,15}$/.test(s) ? Number(s) : NaN);

/** Step 1: fresh secrets for one swap. Persist the returned record BEFORE sending anything. */
export function newSwapRecord({ claimer, quote, network }) {
  if (quote?.asset !== 'usdc' || (quote.direction !== undefined && quote.direction !== 'xmr-usdc')) throw new Error('not-a-xmr-usdc-quote');
  const net = tokenNetwork(network);
  if (quote.mint !== net.mint) throw new Error('quote-mint-not-pinned');
  const amount = baseUnits(quote.amount);
  if (!(Number.isSafeInteger(amount) && amount > 0 && amount <= USDC_MAX_LOCK_BASE)) throw new Error('amount-outside-limits');
  const a = randomScalar(), v = randomScalar(), fee = Keypair.generate();
  return {
    kind: USDC_RECORD_KIND, asset: 'usdc', network, createdAt: Date.now(), quote, claimer, swapId: quote.swapId, mint: net.mint,
    a: hex(toLE(a)), A: hex(pub(a)), v: hex(toLE(v)), V: hex(pub(v)), proofA: proveShare(a, unhex(quote.swapId), 0),
    feePayerSecret: hex(fee.secretKey), feePayer: fee.publicKey.toBase58(), status: 'quoted',
  };
}
/** What goes to the maker (never `a`). The private view key is shared by design. */
export const swapRequest = (r) => ({ asset: 'usdc', quoteId: r.quote.quoteId, claimer: r.claimer, feePayer: r.feePayer, A: r.A, proofA: r.proofA, v: r.v });

/** Step 2: accept the maker's answer only if it is self-consistent. `now` = the user's own clock (seconds). */
export function acceptMakerLock(r, m, now = Math.floor(Date.now() / 1000)) {
  if (!timelocksAcceptable(m.t0, m.t1, now)) throw new Error('timelocks-outside-bounds');
  const B = unhex(m.B);
  if (!verifyShare(B, m.proofB, unhex(r.swapId), 1)) throw new Error('maker-share-proof-invalid');
  const joint = moneroAddress(addPoints(unhex(r.A), B), unhex(r.V), r.network === 'mainnet' ? 'mainnet' : 'stagenet');
  if (joint !== m.jointAddress) throw new Error('joint-address-mismatch');
  const pda = tokenSwapPda(tokenNetwork(r.network), new PublicKey(m.refunder), unhex(r.swapId), false).toBase58();
  if (pda !== m.pda) throw new Error('pda-mismatch');
  if (m.xmrAtomic !== r.quote.xmrAtomic || m.amount !== r.quote.amount || (m.mint !== undefined && m.mint !== r.mint)) throw new Error('terms-mismatch');
  return { ...r, B: m.B, proofB: m.proofB, refunder: m.refunder, pda, jointAddress: joint, t0: m.t0, t1: m.t1, acceptedAt: now, lockSig: m.lockSig, status: 'maker-locked' };
}

/** Observations -> next action. chain = readChainIndependent(...). */
export function nextAction(r, chain) {
  const extra = chain.claimerTokenExists === false ? ATA_RENT_LAMPORTS : 0;
  const effective = Number.isSafeInteger(chain.feePayerLamports) ? chain.feePayerLamports - extra : chain.feePayerLamports;
  return aliceNext({
    now: chain.now, pda: chain.pda, outcome: chain.outcome, quoteExpiresAt: r.quote.expiresAt, feePayerLamports: effective,
    xmrLockTxid: r.xmrLockTxid ?? (r.fundingAttempted ? 'unknown' : null), xmrRecovered: !!r.xmrRecoveredTxids,
    terms: { A: r.A, B: r.B, claimer: r.claimer, lamports: baseUnits(r.quote.amount), refunder: r.refunder, t0: r.t0, t1: r.t1, acceptedAt: r.acceptedAt,
      bobProofOk: !!r.proofB && verifyShare(unhex(r.B), r.proofB, unhex(r.swapId), 1) },
  });
}

/**
 * The claim, signed by the throwaway fee payer: (create the user's USDC account if missing), claim the USDC into it, and return
 * the leftover gas to the user in the same transaction. Returns base64 wire bytes.
 */
export function buildClaimTx(r, { blockhash, feePayerLamports, claimerTokenExists }) {
  const need = FEE + (claimerTokenExists ? 0 : ATA_RENT_LAMPORTS);
  if (!Number.isSafeInteger(feePayerLamports) || feePayerLamports < need) throw new Error('fee-payer-underfunded');
  const net = tokenNetwork(r.network);
  const fee = Keypair.fromSecretKey(unhex(r.feePayerSecret));
  const claimer = new PublicKey(r.claimer);
  const tx = new Transaction({ feePayer: fee.publicKey, recentBlockhash: blockhash });
  if (!claimerTokenExists) tx.add(createAtaIdempotentIx({ payer: fee.publicKey, owner: claimer, mint: net.mintKey }));
  tx.add(tokenClaimIx(net, { refunder: new PublicKey(r.refunder), swapId: unhex(r.swapId), claimer, secret: unhex(r.a), strict: false }));
  const rest = feePayerLamports - need;
  if (rest > 0) tx.add(SystemProgram.transfer({ fromPubkey: fee.publicKey, toPubkey: claimer, lamports: rest }));
  tx.sign(fee);
  return Buffer.from(tx.serialize()).toString('base64');
}

/** After a refund: the full Monero keys of the joint address, to sweep back to the user. */
export function recoveryKeys(r, revealedB) {
  const b = fromLE(unhex(revealedB));
  if (hex(pub(b)) !== r.B) throw new Error('revealed-scalar-does-not-open-B');
  const spend = addScalars(fromLE(unhex(r.a)), b);
  const address = moneroAddress(pub(spend), unhex(r.V), r.network === 'mainnet' ? 'mainnet' : 'stagenet');
  if (address !== r.jointAddress) throw new Error('joint-key-mismatch');
  return { primaryAddress: address, privateSpendKey: hex(toLE(spend)), privateViewKey: r.v, restoreHeight: Math.max(0, (r.xmrLockHeight ?? 0) - 20) };
}

/**
 * Server-side broadcast policy for a USDC claim (also unit-tested): [create-ATA for the claimer's pinned-mint account paid by the
 * fee payer], the token claim on the pinned program, [leftover SOL only to the claimer]. Nothing else may ride along.
 */
export function isAllowedUsdcClaimTx(tx, { network }) {
  const net = tokenNetwork(network);
  const ixs = [...tx.instructions];
  let i = 0;
  if (ixs[i]?.programId.equals(ATA_PROGRAM_ID)) {
    const c = ixs[i];
    if (c.data.length !== 1 || c.data[0] !== 1 || !c.keys[0].pubkey.equals(tx.feePayer) || !c.keys[3].pubkey.equals(net.mintKey)) return false;
    i++;
  }
  const claim = ixs[i];
  if (!claim || !claim.programId.equals(net.program) || claim.data.length !== 40 || !Buffer.from(claim.data.subarray(0, 8)).equals(disc('claim'))) return false;
  if (!claim.keys[2].pubkey.equals(net.mintKey)) return false;
  const claimerToken = claim.keys[3].pubkey;
  if (i === 1 && !ixs[0].keys[1].pubkey.equals(claimerToken)) return false;          // the created account is the one being paid
  i++;
  if (ixs[i]) {
    const t = ixs[i];
    if (!t.programId.equals(SystemProgram.programId) || !t.keys[0].pubkey.equals(tx.feePayer)) return false;
    if (!ata(t.keys[1].pubkey, net.mintKey).equals(claimerToken)) return false;          // leftover only to the claimer
    i++;
  }
  return i === ixs.length && ixs.length <= 3;
}

/**
 * The ONLY chain view used for money-moving decisions: an independent public RPC, never Grain's server (H1, H2, H7).
 * Returns { now, pda, outcome, blockhash, feePayerLamports, claimerTokenExists, historyCursor }.
 */
export async function readChainIndependent(r, rpcCall, { maxPages = 20 } = {}) {
  const net = tokenNetwork(r.network), program = net.programId;
  let historyCursor = r.historyCursor ?? null;
  const slot = await rpcCall('getSlot', [{ commitment: 'confirmed' }]);
  const now = await rpcCall('getBlockTime', [slot]);
  if (!Number.isSafeInteger(now)) throw new Error('chain-time-unavailable');
  const acc = (await rpcCall('getAccountInfo', [r.pda, { encoding: 'base64', commitment: 'confirmed' }]))?.value ?? null;
  let pda = null, outcome = null;
  if (acc && acc.owner === program) { try { pda = coreView(decodeTokenSwap(Buffer.from(acc.data[0], 'base64'), false), net); } catch { pda = null; } }
  if (!pda) {
    let before = historyCursor ?? undefined;
    outer: for (let page = 0; page < maxPages; page++) {
      const rows = (await rpcCall('getSignaturesForAddress', [r.pda, { limit: 1000, before, commitment: 'confirmed' }])) ?? [];
      for (const row of rows) {
        if (row.err) continue;
        const tx = await rpcCall('getTransaction', [row.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]);
        if (!tx?.transaction?.message || tx.meta?.err) continue;
        const c = matchRevealedToken(tx.transaction.message, { pda: r.pda, which: 'claim', expectedPoint: r.A, programId: program });
        if (c) { outcome = { kind: 'claimed', secret: hex(c), sig: row.signature }; break outer; }
        const f = matchRevealedToken(tx.transaction.message, { pda: r.pda, which: 'refund', expectedPoint: r.B, programId: program });
        if (f) { outcome = { kind: 'refunded', secret: hex(f), sig: row.signature }; break outer; }
      }
      if (rows.length < 1000) { historyCursor = null; break; }
      before = rows[rows.length - 1].signature;
      historyCursor = before;
    }
    if (outcome) historyCursor = null;
  }
  const feePayerLamports = (await rpcCall('getBalance', [r.feePayer, { commitment: 'confirmed' }]))?.value;
  const tokenAcc = await rpcCall('getAccountInfo', [ata(r.claimer, net.mintKey).toBase58(), { encoding: 'base64', commitment: 'confirmed' }]);
  const claimerTokenExists = Boolean(tokenAcc?.value);
  const blockhash = (await rpcCall('getLatestBlockhash', [{ commitment: 'confirmed' }]))?.value?.blockhash;
  if (!Number.isSafeInteger(feePayerLamports) || typeof blockhash !== 'string') throw new Error('chain-read-incomplete');
  return { now, pda, outcome, blockhash, feePayerLamports, claimerTokenExists, historyCursor };
}

/** Last check right before secret-bearing bytes leave the device (after any await): own clock only. */
export const claimStillSafe = (r, localNow = Math.floor(Date.now() / 1000)) => localNow < r.t1 - MARGIN;
