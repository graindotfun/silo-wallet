// Silo's store for the USDC <-> XMR test swap: the test wallet, the payment journal and the swap records live in ONE row of the
// wallet's encrypted conversion journal (bridge.saveRecord), so they travel in Silo's own backup and restore with it. One fixed row,
// updated by revision, never one row per swap: that journal is bounded (64 rows, no delete) and is shared with real swaps, which
// must never be crowded out by test swaps. The monero-ts cache (a speed-up only) stays in this device's store, outside the backup.
export const SILO_TEST_STATE_KIND = 'usdc-xmr-test-state-v1';
/** sha256("usdc-xmr-test-state-v1"): the fixed journal row id (64 hex, as the journal requires). */
export const SILO_TEST_STATE_ID = 'edb8d7fed25be2adf9d146cd7e667ee2d62dcb48017f40cbb12a6ff6e5b344d6';
export const KEEP_FINISHED = 10;
const FINAL = new Set(['done', 'rejected']);

/** Active records always; then the most recent finished ones, up to KEEP_FINISHED. */
export function trimRecords(records) {
  const active = records.filter((r) => !FINAL.has(r.status));
  const finished = records.filter((r) => FINAL.has(r.status)).sort((a, b) => b.createdAt - a.createdAt).slice(0, KEEP_FINISHED);
  return [...active, ...finished];
}

/** bridge = { records(), saveRecord(record) } (the Silo atomic bridge); device = { get, set } for the cache only. */
export function createSiloTestStore({ bridge, device = null }) {
  const row = () => bridge.records().find((r) => r?.kind === SILO_TEST_STATE_KIND && r?.swapId === SILO_TEST_STATE_ID) ?? null;
  let state = row()?.state ?? { wallet: null, records: [], journal: {} };
  let queue = Promise.resolve();
  const save = () => { const next = queue.then(() => bridge.saveRecord({ kind: SILO_TEST_STATE_KIND, swapId: SILO_TEST_STATE_ID, state })); queue = next.catch(() => {}); return next; };
  return Object.freeze({
    async get(name) {
      if (name === 'xmrCache') return device ? device.get('silo-xmrCache') : null;
      if (!['wallet', 'records', 'journal'].includes(name)) return null;
      return structuredClone(state[name] ?? null);
    },
    async set(name, value) {
      if (name === 'xmrCache') { if (device) await device.set('silo-xmrCache', value); return; }
      if (!['wallet', 'records', 'journal'].includes(name)) throw new Error('unknown-key');
      state = { ...state, [name]: name === 'records' ? trimRecords(value) : value };
      await save();
    },
  });
}
