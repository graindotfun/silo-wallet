// Monero STAGENET access for the USDC <-> XMR test swap, in the browser through the pinned monero-ts bundle. Every wallet here is
// in memory only; the node is checked to be stagenet before any key is opened. Used for: the user's test wallet (pay a swap,
// receive swept XMR), the view-only scan of a joint swap address, and the sweep of a joint address once its full key is known.

/** Same rule as lib/silo/xmr-adapter.mjs siloXmrWatchUsable (and the maker's usableFromTransfers): only unlock_time 0 outputs count,
 * the pool counts with 0 confirmations, the depth is the shallowest output's. Kept local so this bundle does not pull the wallet adapter. */
export function watchUsable(txs) {
  let atomic = 0n, confirmations = Infinity, seen = 0;
  for (const tx of Array.isArray(txs) ? txs.slice(0, 10000) : []) {
    if (tx.getIsFailed?.() === true) continue;
    const amount = BigInt(tx.getIncomingAmount?.() ?? 0n); if (amount <= 0n) continue; seen++;
    const conf = tx.getInTxPool?.() === true ? 0 : Number(tx.getNumConfirmations?.() ?? 0); confirmations = Math.min(confirmations, Number.isFinite(conf) ? conf : 0);
    if (BigInt(tx.getUnlockTime?.() ?? 0n) === 0n) atomic += amount;
  }
  return seen ? { atomic: atomic.toString(), confirmations } : null;
}

const REFUSE = async () => { throw new Error('Wallet storage is disabled.'); };
const MEMORY_ONLY_FS = Object.freeze({ readFile: REFUSE, writeFile: REFUSE, unlink: REFUSE, mkdir: REFUSE, stat: REFUSE, access: REFUSE, rename: REFUSE });

export async function assertStagenetNode(uri, fetcher = fetch) {
  const response = await fetcher(`${uri}/get_info`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('The Monero test network is unreachable right now.');
  const info = await response.json();
  if (info?.nettype !== 'stagenet' || info?.stagenet !== true || info?.mainnet === true) throw new Error('The Monero node is not on stagenet.');
  return { height: Number(info.height) };
}

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytesOf = (x) => new Uint8Array(x.buffer ?? x, x.byteOffset ?? 0, x.byteLength);

async function openFromKeys(sdk, uri, { primaryAddress, privateViewKey, privateSpendKey = undefined, restoreHeight = 0 }, cache = null) {
  await sdk.LibraryUtils.setLogLevel(0);
  const base = { networkType: sdk.MoneroNetworkType.STAGENET, password: '', server: { uri }, proxyToWorker: true, isTrustedDaemon: false, fs: MEMORY_ONLY_FS };
  // A saved cache (from this wallet's own getData) skips wallet2's first pass over every block hash since genesis.
  if (cache?.keysData && cache?.cacheData && cache.address === primaryAddress) {
    try { return await sdk.openWalletFull({ ...base, keysData: unb64(cache.keysData), cacheData: unb64(cache.cacheData) }); } catch { /* a stale cache falls back to the keys */ }
  }
  const config = { ...base, primaryAddress, privateViewKey, restoreHeight };
  if (privateSpendKey) config.privateSpendKey = privateSpendKey;
  return sdk.createWalletFull(config);
}

/** The user's stagenet test wallet. */
export async function openTestXmrWallet({ sdk, uri, wallet, cache = null, saveCache = async () => {} }) {
  await assertStagenetNode(uri);
  const w = await openFromKeys(sdk, uri, { primaryAddress: wallet.xmr.address, privateViewKey: wallet.xmr.view, privateSpendKey: wallet.xmr.spend, restoreHeight: Math.max(0, (wallet.xmr.restoreHeight ?? 0) - 10) }, cache);
  let queue = Promise.resolve();
  const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };   // one wallet call at a time
  return Object.freeze({
    address: wallet.xmr.address,
    sync: () => serial(() => w.sync()),
    balance: () => serial(async () => {
      await w.sync();
      const out = { total: String(await w.getBalance()), unlocked: String(await w.getUnlockedBalance()) };
      try { const [k, c] = await w.getData(); await saveCache({ address: wallet.xmr.address, keysData: b64(bytesOf(k)), cacheData: b64(bytesOf(c)) }); } catch { /* the cache is only a speed-up */ }
      return out;
    }),
    /** Pays `atomic` piconero to `address` and relays it. Returns the transaction hash. */
    pay: (address, atomic) => serial(async () => { await w.sync(); const tx = await w.createTx({ accountIndex: 0, address, amount: BigInt(atomic), relay: true }); return tx.getHash(); }),
    /** Confirmations and height of one of our own transactions, or null when the wallet does not know it (yet). */
    txStatus: (hash) => serial(async () => { await w.sync(); const tx = await w.getTx(hash).catch(() => null); if (!tx) return null; return { confirmations: tx.getInTxPool?.() ? 0 : Number(tx.getNumConfirmations?.() ?? 0), height: tx.getHeight?.() ?? null, failed: tx.getIsFailed?.() === true }; }),
    close: () => serial(() => w.close(false)),
  });
}

/**
 * View-only wallets for joint swap addresses, kept open for the session (one per address): the first sync is the slow one, later
 * scans only fetch new blocks. scan() returns { atomic, confirmations } of usable incoming outputs, or null.
 */
export function createJointWatchPool({ sdk, uri }) {
  const open = new Map();
  const get = (keys) => { let p = open.get(keys.primaryAddress); if (!p) { p = (async () => openFromKeys(await sdk(), uri, keys))(); p.catch(() => open.delete(keys.primaryAddress)); open.set(keys.primaryAddress, p); } return p; };
  return Object.freeze({
    scan: async (keys) => { const w = await get(keys); await w.sync(); return watchUsable(await w.getTxs({ isIncoming: true })); },
    cancel: async (keys) => { const p = open.get(keys.primaryAddress); if (p) await (await p).stopSyncing().catch(() => {}); },
    release: async (keys) => { const p = open.get(keys.primaryAddress); open.delete(keys.primaryAddress); if (p) await (await p).close(false).catch(() => {}); },
  });
}

/** Sweeps everything spendable at a joint address (full keys) to `to`. Returns the transaction hashes ([] when nothing is unlocked yet). */
const TXID = /^[0-9a-f]{64}$/;
/** Confirmations of the given transactions as the daemon sees them, or null when the answer does not prove it.
 * Returns 0 while any is in the pool, else the smallest count (>= 1); "Arrived" is shown only from 1.
 * The answer is trusted only if it is complete and exact: status OK, nothing missed, and each requested txid matched by its
 * tx_hash exactly once (no extra, duplicate or unknown entries; order is not relied on). A mined entry needs a positive
 * integer block_height below the node's current height; anything else (null, missing, 0, fractional, string, at or above the
 * tip) makes the whole answer null, never a count. Null means "keep waiting": the swap is never marked received on it. */
export async function txConfirmations(uri, txids, fetcher = fetch) {
  if (!Array.isArray(txids) || !txids.length || txids.some((id) => typeof id !== 'string' || !TXID.test(id)) || new Set(txids).size !== txids.length) {
    throw new Error('txConfirmations needs distinct 64-hex transaction ids.');
  }
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) };
  const r = await fetcher(`${uri}/get_transactions`, { ...init, body: JSON.stringify({ txs_hashes: txids }) });
  if (!r.ok) throw new Error('The Monero test network is unreachable right now.');
  const j = await r.json().catch(() => null);
  if (!j || j.status !== 'OK' || !Array.isArray(j.txs)) return null;
  if (j.missed_tx !== undefined && (!Array.isArray(j.missed_tx) || j.missed_tx.length)) return null;
  if (j.txs.length !== txids.length) return null;
  const byHash = new Map();
  for (const t of j.txs) {
    const h = typeof t?.tx_hash === 'string' ? t.tx_hash.toLowerCase() : null;
    if (!h || !TXID.test(h) || byHash.has(h)) return null;     // unknown shape or a duplicate entry
    byHash.set(h, t);
  }
  const entries = txids.map((id) => byHash.get(id));
  if (entries.some((t) => !t)) return null;                     // an entry for a tx we did not ask about, or one of ours missing
  if (entries.some((t) => typeof t.in_pool !== 'boolean')) return null;
  if (entries.some((t) => t.in_pool === true)) return 0;
  const { height } = await assertStagenetNode(uri, fetcher);
  if (!Number.isSafeInteger(height) || height <= 0) return null;
  const counts = entries.map((t) => (Number.isSafeInteger(t.block_height) && t.block_height > 0 && t.block_height < height ? height - t.block_height : null));
  return counts.some((c) => c === null) ? null : Math.min(...counts);
}

export async function sweepJoint({ sdk, uri, keys, to }) {
  const w = await openFromKeys(sdk, uri, keys);
  try {
    await w.sync();
    // One broadcast only: if this joint address already sent (a sweep that went out before the page closed and before its id
    // was saved), return that transaction instead of sweeping again. Its outputs are spent, so a second sweep could not pay anyway.
    const sent = await w.getTxs({ isOutgoing: true }).catch(() => []);
    if (sent.length) return sent.map((tx) => tx.getHash());
    if (BigInt(await w.getUnlockedBalance()) === 0n) return [];
    const txs = await w.sweepUnlocked({ address: to, accountIndex: 0, relay: true });
    return (Array.isArray(txs) ? txs : []).map((tx) => tx.getHash());
  } finally { await w.close(false).catch(() => {}); }
}
