// USDC <-> XMR: browser-safe client for the xmr_token_swap program (the SPL-token twin of the lamport escrow).
// Program id and mint are PINNED per network here, never taken from configuration or from the maker: a maker that
// locks another mint, or on another program, simply does not match and no money moves on the user's side.
// Instruction layouts are byte-compatible with prototypes/xmr-token-atomic-swap/client/token-sol.mjs (tested).
import { PublicKey, TransactionInstruction, SystemProgram } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { sha256 } from '@noble/hashes/sha256';
import bs58 from 'bs58';
import { pub, hex, fromLE } from './keys.mjs';

export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const ATA_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
/**
 * Per network: the escrow program and the one mint a USDC swap may use. devnet = TEST assets (our own 6-decimal test token
 * standing in for USDC, never redeemable); mainnet has no program yet, so every mainnet call refuses (see MAINNET_GAPS_USDC.md).
 */
export const TOKEN_SWAP_NETWORKS = Object.freeze({
  devnet: Object.freeze({ programId: 'BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih', mint: 'AziSUdjrStTBBx6MqMAv28kjJUxrgMy42PRdwgwcUoua', decimals: 6, symbol: 'USDC', test: true }),
  mainnet: Object.freeze({ programId: null, mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, symbol: 'USDC', test: false }),
});
/** Hard ceiling for one USDC lock in base units (100 USDC), far above any approved per-swap cap; never signed above it. */
export const USDC_MAX_LOCK_BASE = 100_000_000;
/** Lamports a fee payer needs for a token claim that may also create the receiver's USDC account (rent + one fee). */
export const ATA_RENT_LAMPORTS = 2_039_280;

export function tokenNetwork(network) {
  const n = TOKEN_SWAP_NETWORKS[network === 'mainnet' ? 'mainnet' : 'devnet'];
  if (!n.programId) throw new Error('usdc-swap-not-available-on-this-network');
  return { ...n, program: new PublicKey(n.programId), mintKey: new PublicKey(n.mint) };
}

export const disc = (name) => Buffer.from(sha256(new TextEncoder().encode(`global:${name}`))).subarray(0, 8);
const accDisc = (name) => Buffer.from(sha256(new TextEncoder().encode(`account:${name}`))).subarray(0, 8);
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const i64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };
const b32 = (x, what) => { const b = Buffer.from(x); if (b.length !== 32) throw new Error(`Invalid ${what}.`); return b; };
const key = (k) => (k instanceof PublicKey ? k : new PublicKey(k));

export const seedFor = (strict) => Buffer.from(strict ? 'tswap-strict' : 'tswap');
export const tokenSwapPda = (net, refunder, swapId, strict) => PublicKey.findProgramAddressSync([seedFor(strict), key(refunder).toBuffer(), b32(swapId, 'swap id')], net.program)[0];
export const tokenVaultPda = (net, swap) => PublicKey.findProgramAddressSync([Buffer.from('vault'), key(swap).toBuffer()], net.program)[0];
export const ata = (owner, mint) => PublicKey.findProgramAddressSync([key(owner).toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), key(mint).toBuffer()], ATA_PROGRAM_ID)[0];

export const createAtaIdempotentIx = ({ payer, owner, mint }) => new TransactionInstruction({
  programId: ATA_PROGRAM_ID,
  keys: [
    { pubkey: key(payer), isSigner: true, isWritable: true }, { pubkey: ata(owner, mint), isSigner: false, isWritable: true },
    { pubkey: key(owner), isSigner: false, isWritable: false }, { pubkey: key(mint), isSigner: false, isWritable: false },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  ],
  data: Buffer.from([1]),
});

export function tokenLockIx(net, { refunder, swapId, claimer, claimPoint, refundPoint, amount, t0, t1, strict }) {
  const swap = tokenSwapPda(net, refunder, swapId, strict);
  return new TransactionInstruction({
    programId: net.program,
    keys: [
      { pubkey: key(refunder), isSigner: true, isWritable: true }, { pubkey: net.mintKey, isSigner: false, isWritable: false },
      { pubkey: ata(refunder, net.mintKey), isSigner: false, isWritable: true }, { pubkey: swap, isSigner: false, isWritable: true },
      { pubkey: tokenVaultPda(net, swap), isSigner: false, isWritable: true }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc(strict ? 'lock_strict' : 'lock'), b32(swapId, 'swap id'), key(claimer).toBuffer(), b32(claimPoint, 'claim point'), b32(refundPoint, 'refund point'), u64(amount), i64(t0), i64(t1)]),
  });
}
export const tokenReadyIx = (net, { refunder, swapId, strict }) => new TransactionInstruction({
  programId: net.program,
  keys: [{ pubkey: key(refunder), isSigner: true, isWritable: false }, { pubkey: tokenSwapPda(net, refunder, swapId, strict), isSigner: false, isWritable: true }],
  data: disc(strict ? 'set_ready_strict' : 'set_ready'),
});
export function tokenClaimIx(net, { refunder, swapId, claimer, secret, strict }) {
  const swap = tokenSwapPda(net, refunder, swapId, strict);
  return new TransactionInstruction({
    programId: net.program,
    keys: [
      { pubkey: swap, isSigner: false, isWritable: true }, { pubkey: tokenVaultPda(net, swap), isSigner: false, isWritable: true },
      { pubkey: net.mintKey, isSigner: false, isWritable: false }, { pubkey: ata(claimer, net.mintKey), isSigner: false, isWritable: true },
      { pubkey: key(refunder), isSigner: false, isWritable: true }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc(strict ? 'claim_strict' : 'claim'), b32(secret, 'secret')]),
  });
}
export function tokenRefundIx(net, { refunder, swapId, secret, strict }) {
  const swap = tokenSwapPda(net, refunder, swapId, strict);
  return new TransactionInstruction({
    programId: net.program,
    keys: [
      { pubkey: swap, isSigner: false, isWritable: true }, { pubkey: tokenVaultPda(net, swap), isSigner: false, isWritable: true },
      { pubkey: net.mintKey, isSigner: false, isWritable: false }, { pubkey: ata(refunder, net.mintKey), isSigner: false, isWritable: true },
      { pubkey: key(refunder), isSigner: false, isWritable: true }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc(strict ? 'refund_strict' : 'refund'), b32(secret, 'secret')]),
  });
}

export const TOKEN_SWAP_ACCOUNT_LEN = 8 + 219;
export const STRICT_TOKEN_SWAP_ACCOUNT_LEN = 8 + 227;
/** Decodes a TokenSwap / StrictTokenSwap account (tag and size checked). Throws on anything else. */
export function decodeTokenSwap(data, strict) {
  const all = Buffer.from(data);
  if (all.length !== (strict ? STRICT_TOKEN_SWAP_ACCOUNT_LEN : TOKEN_SWAP_ACCOUNT_LEN) || !all.subarray(0, 8).equals(accDisc(strict ? 'StrictTokenSwap' : 'TokenSwap'))) throw new Error('not-a-token-swap-account');
  const d = all.subarray(8), h = (b) => Buffer.from(b).toString('hex');
  const out = {
    refunder: new PublicKey(d.subarray(0, 32)).toBase58(), claimer: new PublicKey(d.subarray(32, 64)).toBase58(),
    claimPoint: h(d.subarray(64, 96)), refundPoint: h(d.subarray(96, 128)), amount: d.readBigUInt64LE(128).toString(),
    t0: Number(d.readBigInt64LE(136)), t1: Number(d.readBigInt64LE(144)), ready: d[152] === 1, swapId: h(d.subarray(153, 185)),
    mint: new PublicKey(d.subarray(186, 218)).toBase58(),
  };
  if (strict) out.claimCommittedAt = Number(d.readBigInt64LE(219));
  return out;
}
/**
 * The view the shared decision cores (swap-core / reverse-core) understand: they compare `lamports`, so the token amount is
 * mapped onto it, and an escrow on any mint other than the pinned one is made to mismatch (lamports -1): the cores then never
 * pay XMR, set ready or claim against it.
 */
export function coreView(decoded, net) {
  if (!decoded) return null;
  const n = Number(decoded.amount);
  return { ...decoded, lamports: decoded.mint === net.mint && Number.isSafeInteger(n) ? n : -1 };
}

/** Right program, right tag, THIS swap account first, and the scalar opens the expected point. */
export function matchRevealedToken(message, { pda, which, expectedPoint, programId }) {
  const want = disc(which);
  const keys = (message.staticAccountKeys ?? message.accountKeys ?? []).map((k) => (typeof k === 'string' ? k : k.toBase58()));
  for (const ix of message.compiledInstructions ?? message.instructions ?? []) {
    if (keys[ix.programIdIndex] !== programId) continue;
    const accounts = ix.accountKeyIndexes ?? ix.accounts ?? [];
    if (keys[accounts[0]] !== pda) continue;
    const data = Buffer.from(typeof ix.data === 'string' ? bs58.decode(ix.data) : ix.data);
    if (data.length !== 40 || !data.subarray(0, 8).equals(want)) continue;
    const secret = new Uint8Array(data.subarray(8, 40));
    try { if (hex(pub(fromLE(secret))) !== expectedPoint) continue; } catch { continue; }
    return secret;
  }
  return null;
}

/**
 * The strict lock of THIS escrow in a transaction message (json or compiled): right program, the refunder as account 0 and
 * signer, this PDA as account 3, the pinned mint as account 1, and the exact lock_strict layout. Returns its terms or null.
 * Used to rebuild a registration from history after the escrow account was closed (claimed or refunded).
 */
export function matchTokenLock(message, { pda, refunder, programId, mint }) {
  const want = disc('lock_strict');
  const str = (k) => (typeof k === 'string' ? k : k.toBase58());   // json encoding gives strings, a compiled message PublicKeys
  const keys = (message.staticAccountKeys ?? message.accountKeys ?? []).map(str);
  for (const ix of message.compiledInstructions ?? message.instructions ?? []) {
    if (keys[ix.programIdIndex] !== programId) continue;
    const accounts = ix.accountKeyIndexes ?? ix.accounts ?? [];
    if (keys[accounts[0]] !== refunder || keys[accounts[1]] !== mint || keys[accounts[3]] !== pda) continue;
    const data = Buffer.from(typeof ix.data === 'string' ? bs58.decode(ix.data) : ix.data);
    if (data.length !== 8 + 32 * 4 + 8 * 3 || !data.subarray(0, 8).equals(want)) continue;
    const h = (a, b) => data.subarray(a, b).toString('hex');
    return { swapId: h(8, 40), claimer: new PublicKey(data.subarray(40, 72)).toBase58(), claimPoint: h(72, 104), refundPoint: h(104, 136),
      amount: data.readBigUInt64LE(136).toString(), t0: Number(data.readBigInt64LE(144)), t1: Number(data.readBigInt64LE(152)) };
  }
  return null;
}

/** USDC base units -> "1.4554" (no trailing zeros). */
export function usdcText(base) {
  const v = BigInt(base), whole = v / 1_000_000n, frac = (v % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}
