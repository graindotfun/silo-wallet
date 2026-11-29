// USDC -> XMR: the only Solana transactions the user's wallet signs for a no-bridge USDC swap, as the refunder (the user locks
// USDC). Three exact layouts of the token program's STRICT mode: lock_strict, set_ready_strict, refund_strict, on the
// `tswap-strict` escrow with the pinned mint. Each is rebuilt from its decoded fields and compared byte for byte, so no other
// instruction, account, mint or program can ride along. Same rules as refunder-tx.mjs (SOL -> XMR): the owner is the fee
// payer and only signer, the amount stays under a hard ceiling, the timelocks have the agreed shape (U1, U5).
import { PublicKey, ComputeBudgetProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { REV_T0_LEAD, REV_CLAIM_WINDOW, REV_LEAD_SLACK } from './reverse-core.mjs';
import { tokenNetwork, tokenLockIx, tokenReadyIx, tokenRefundIx, tokenSwapPda, disc, USDC_MAX_LOCK_BASE } from './token-swap.mjs';

const CU = 100_000;
const D = { lock: disc('lock_strict'), ready: disc('set_ready_strict'), refund: disc('refund_strict') };
const b32 = (x, what) => { const b = Buffer.from(x); if (b.length !== 32) throw Error(`Invalid ${what}.`); return b; };

export const usdcSwapPda = (network, owner, swapId) => tokenSwapPda(tokenNetwork(network), owner, b32(swapId, 'swap id'), true);

function programIx(net, kind, f) {
  const base = { refunder: new PublicKey(f.owner), swapId: b32(f.swapId, 'swap id'), strict: true };
  if (kind === 'lock') return tokenLockIx(net, { ...base, claimer: new PublicKey(f.claimer), claimPoint: b32(f.claimPoint, 'claim point'), refundPoint: b32(f.refundPoint, 'refund point'), amount: f.amount, t0: f.t0, t1: f.t1 });
  if (kind === 'ready') return tokenReadyIx(net, base);
  if (kind === 'refund') return tokenRefundIx(net, { ...base, secret: b32(f.secret, 'secret') });
  throw Error('Unknown swap transaction.');
}
/** One unsigned refunder transaction for the USDC swap (the owner pays the fee and is the only signer). */
export function buildUsdcRefunderTx(network, kind, fields, blockhash) {
  const net = tokenNetwork(network);
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU }), programIx(net, kind, fields)];
  return new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(fields.owner), recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
}

/** Decodes and verifies a USDC refunder transaction; returns { kind, terms, rebuild(swapId) }. Throws on anything else. */
export function inspectUsdcRefunderTx(network, tx, { now }) {
  const net = tokenNetwork(network);
  if (!(tx instanceof VersionedTransaction)) throw Error('A versioned transaction is required.');
  const m = tx.message;
  if (m.addressTableLookups?.length) throw Error('Lookup tables are not allowed.');
  if (m.header.numRequiredSignatures !== 1 || tx.signatures.length !== 1) throw Error('Exactly one signer is allowed.');
  if (m.compiledInstructions.length !== 2) throw Error('Unexpected instructions.');
  const keys = m.staticAccountKeys, owner = keys[0].toBase58(), ix = m.compiledInstructions[1];
  if (!keys[ix.programIdIndex]?.equals(net.program)) throw Error('Not the swap program.');
  const data = Buffer.from(ix.data), tag = data.subarray(0, 8);
  let kind, terms;
  if (tag.equals(D.lock) && data.length === 8 + 32 * 4 + 24) {
    kind = 'lock';
    const amount = data.readBigUInt64LE(136);
    terms = { owner, swapId: data.subarray(8, 40), claimer: new PublicKey(data.subarray(40, 72)).toBase58(), claimPoint: data.subarray(72, 104), refundPoint: data.subarray(104, 136),
      amount: amount.toString(), t0: Number(data.readBigInt64LE(144)), t1: Number(data.readBigInt64LE(152)) };
    if (!(amount > 0n && amount <= BigInt(USDC_MAX_LOCK_BASE))) throw Error('Swap amount outside the allowed range.');
    if (!Number.isSafeInteger(now) || Math.abs(terms.t0 - (now + REV_T0_LEAD)) > REV_LEAD_SLACK || terms.t1 - terms.t0 !== REV_CLAIM_WINDOW) throw Error('Swap deadlines do not have the agreed shape.');
    if (terms.claimer === owner) throw Error('The maker cannot be this wallet.');
  } else if (tag.equals(D.ready) && data.length === 8) { kind = 'ready'; terms = { owner }; }
  else if (tag.equals(D.refund) && data.length === 40) { kind = 'refund'; terms = { owner, secret: data.subarray(8, 40) }; }
  else throw Error('Not a reviewed swap instruction.');
  return { kind, terms, rebuild: (swapId) => {
    const f = { ...terms, swapId: kind === 'lock' ? terms.swapId : swapId };
    const again = buildUsdcRefunderTx(network, kind, f, m.recentBlockhash);
    if (!Buffer.from(again.message.serialize()).equals(Buffer.from(m.serialize()))) throw Error('The swap transaction does not match its reviewed layout.');
    return f;
  } };
}

const hexOf = (b) => Buffer.from(b).toString('hex');
/**
 * The keyring's check before it signs a USDC swap step: exactly the reviewed layout, this wallet, this swap, and for a lock the
 * accepted offer ({ claimer, claimPoint, refundPoint (hex), amount (decimal string), t0, t1 }); for a refund { secret (hex) }.
 */
export function verifyUsdcRefunderTx(network, encoded, expected, { address, now }) {
  if (typeof encoded !== 'string' || !expected || typeof expected !== 'object') throw Error('A swap transaction and its record are required.');
  if (!/^[0-9a-f]{64}$/.test(expected.swapId ?? '')) throw Error('Invalid swap id.');
  const tx = VersionedTransaction.deserialize(Buffer.from(encoded, 'base64'));
  const seen = inspectUsdcRefunderTx(network, tx, { now });
  if (seen.kind !== expected.kind) throw Error('Unexpected swap step.');
  const f = seen.rebuild(Buffer.from(expected.swapId, 'hex'));
  if (f.owner !== address) throw Error('The transaction belongs to another wallet.');
  if (hexOf(f.swapId) !== expected.swapId) throw Error('The transaction belongs to another swap.');
  if (seen.kind === 'lock' && !(f.claimer === expected.claimer && hexOf(f.claimPoint) === expected.claimPoint && hexOf(f.refundPoint) === expected.refundPoint
    && f.amount === String(expected.amount) && f.t0 === expected.t0 && f.t1 === expected.t1)) throw Error('The lock does not match the accepted offer.');
  if (seen.kind === 'refund' && hexOf(f.secret) !== expected.secret) throw Error('The refund does not match this swap.');
  return tx;
}
