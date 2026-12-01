import { siloNativeVaultWrap, sameStoredRecord, isNativeWrapped, SILO_NATIVE_WRAP_SCOPE } from './native-vault-wrap.mjs';
/** Ciphertext-only, distinct from the Monero vault and account prototype. Same-origin
 * Web Locks excludes cooperating tabs; it is not a hardware/key revocation boundary.
 * `wrap` exists only inside the Silo phone apps (lib/silo/native-vault-wrap.mjs); without it this store is exactly the web store. */
export async function openNativeKeyringStore(chain, { factory = globalThis.indexedDB, locks = globalThis.navigator?.locks, network = 'mainnet', wrap = siloNativeVaultWrap() } = {}) {
  if (chain === 'btc' ? !['mainnet', 'testnet', 'signet'].includes(network) : network !== 'mainnet' && !(network === 'devnet' && chain === 'solana')) throw Error('Unsupported native wallet network.');
  if (!['solana', 'evm', 'btc'].includes(chain) || !factory || !locks?.request) throw Error('Native wallet storage and exclusive tab locking are required.');
  // Bitcoin has one slot PER NETWORK (its own database and its own lock), so a mainnet wallet and a test wallet can never share or overwrite state.
  const slot = chain === 'btc' ? `btc-${network}` : chain;
  let release, database, cancelOpen, closed = false; const listeners = new Set();
  const pagehide = () => close();
  const close = () => { if (!closed) { closed = true; globalThis.removeEventListener?.('pagehide', pagehide); database?.close(); release?.(); cancelOpen?.(Error('Native wallet store was closed while opening.')); for (const listener of listeners) listener(); listeners.clear(); } };
  globalThis.addEventListener?.('pagehide', pagehide);
  const acquired = new Promise((resolve, reject) => {
    cancelOpen = reject;
    locks.request(`silo-native-keyring-v1:${slot}`, { mode: 'exclusive', ifAvailable: true }, async lock => {
      if (closed) { reject(Error('Native wallet store was closed while opening.')); return; }
      if (!lock) { reject(Error('Native wallet is open in another tab.')); return; }
      const held = new Promise(done => { release = done; }); resolve(); await held;
    }).catch(reject);
  });
  try {
    await acquired;
    if (closed) throw Error('Native wallet store was closed while opening.');
    database = await new Promise((resolve, reject) => {
      let refused = false;
      cancelOpen = reject;
      const request = factory.open(`silo-native-keyring-v1-${slot}`, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('vault');
      request.onsuccess = () => { if (refused || closed) { request.result.close(); reject(Error('Native wallet store was closed while opening.')); return; } resolve(request.result); };
      request.onerror = request.onblocked = () => { refused = true; reject(Error('Native wallet storage is unavailable.')); };
    });
    cancelOpen = undefined;
    if (closed) { database.close(); throw Error('Native wallet store was closed while opening.'); }
    database.onversionchange = close;
  } catch (error) { close(); throw error; }
  const transact = (mode, create) => new Promise((resolve, reject) => {
    if (closed) { reject(Error('Native wallet store is closed.')); return; }
    let result; const tx = database.transaction('vault', mode), vault = tx.objectStore('vault'), request = vault.get('wallet');
    request.onsuccess = () => {
      if (mode === 'readonly') result = request.result ?? null;
      else if (!request.result) { vault.add(create, 'wallet'); result = true; } else result = false;
    };
    tx.oncomplete = () => resolve(result); tx.onabort = tx.onerror = () => reject(Error('Native wallet storage failed.'));
  });
  const names = ['scope','version','chain','network','address','kdf','iterations','cipher','salt','iv','ciphertext'];
  const invalid = envelope => (!envelope || Object.keys(envelope).length !== names.length || names.some(name => !Object.hasOwn(envelope, name))
        || envelope.scope !== 'silo-native-keyring-v1' || envelope.version !== 1 || envelope.chain !== chain || envelope.network !== network
        || envelope.kdf !== 'PBKDF2-SHA256' || envelope.iterations !== 600000 || envelope.cipher !== 'AES-256-GCM'
        || typeof envelope.address !== 'string' || envelope.address.length > 64
        || !/^[0-9a-f]{32}$/.test(envelope.salt) || !/^[0-9a-f]{24}$/.test(envelope.iv) || !/^[0-9a-f]{96}$/.test(envelope.ciphertext));
  const store = {
    get closed() { return closed; }, read: () => transact('readonly'),
    create: envelope => {
      if (invalid(envelope)) return Promise.reject(Error('Only an encrypted native wallet envelope may be stored.'));
      return transact('readwrite', structuredClone(envelope));
    },
    /** Replaces the stored wallet with another sealed envelope of the SAME address in ONE transaction (the old copy is never absent): used only by the
     * one-passphrase switch, after the new file was verified. Refuses when nothing is stored, when the address differs, or when the envelope is malformed. */
    replace: envelope => new Promise((resolve, reject) => {
      if (closed) { reject(Error('Native wallet store is closed.')); return; }
      if (invalid(envelope)) { reject(Error('Only an encrypted native wallet envelope may be stored.')); return; }
      let ok = false; const tx = database.transaction('vault', 'readwrite'), vault = tx.objectStore('vault'), request = vault.get('wallet');
      request.onsuccess = () => { const current = request.result; if (current && current.address === envelope.address) { vault.put(structuredClone(envelope), 'wallet'); ok = true; } else tx.abort(); };
      tx.oncomplete = () => resolve(ok); tx.onabort = tx.onerror = () => reject(Error('Native wallet storage failed.'));
    }),
    /** Deletes this browser's encrypted copy of the wallet. The caller has already shown the person what that means and asked for a typed confirmation; no passphrase is needed (someone who cannot unlock must still be able to clear the slot). */
    remove: () => new Promise((resolve, reject) => {
      if (closed) { reject(Error('Native wallet store is closed.')); return; }
      const tx = database.transaction('vault', 'readwrite'); tx.objectStore('vault').delete('wallet');
      tx.oncomplete = () => resolve(true); tx.onabort = tx.onerror = () => reject(Error('Native wallet storage failed.'));
    }),
    close,
    onClose(listener) { if (closed) listener(); else listeners.add(listener); },
  };
  if (!wrap) return store;
  /* Phone apps only: the same store with every stored envelope wrapped by the device keystore (see lib/silo/native-vault-wrap.mjs).
   * Validation runs on the envelope itself, before wrapping. Every mutation (create, replace, remove) is a strict-durability transaction
   * and resolves only after it committed; create/replace also need the native wrap verified first. Any failure rejects and leaves the stored
   * wallet as it was. A record that cannot be unwrapped throws on read (never "no wallet"), so create still refuses to overwrite it.
   * occupancy() never opens the record (shape plus one small native check of the first part), so the typed removal can clear an
   * 'unreadable' slot. An older unwrapped record is 'unwrapped' there; the read that unlocks it rewrites it wrapped in place, only while it
   * is still the same record, and sets `protection` ('protected', or 'unprotected' when that failed and the record was kept).
   * remove() needs no unwrap. */
  const name = `silo-native-keyring-v1-${slot}/vault/wallet`;
  const strict = (decide, failure = 'Native wallet storage failed.') => new Promise((resolve, reject) => {
    if (closed) { reject(Error('Native wallet store is closed.')); return; }
    let result; const tx = database.transaction('vault', 'readwrite', { durability: 'strict' }), vault = tx.objectStore('vault'), request = vault.get('wallet');
    request.onsuccess = () => { result = decide(request.result ?? null, vault, tx); };
    tx.oncomplete = () => resolve(result); tx.onabort = tx.onerror = () => reject(Error(failure));
  });
  const swap = (expected, record) => strict((current, vault, tx) => { if (sameStoredRecord(current, expected)) { vault.put(record, 'wallet'); return true; } tx.abort(); return false; });
  const migrate = stored => wrap.serial(async () => swap(stored, await wrap.seal(name, stored))).then(Boolean, () => false);
  store.protection = null;
  store.read = async () => {
    const stored = await transact('readonly'), value = await wrap.open(name, stored);
    if (value && value === stored) store.protection = await migrate(stored) ? 'protected' : 'unprotected';
    else if (value) store.protection = 'protected';
    return value;
  };
  /** 'empty' | 'stored' (wrapped, first part opens) | 'unwrapped' (older record; migrated by the read that unlocks it) | 'unreadable'.
   * Metadata and one small native call only; never the passphrase. */
  store.occupancy = async () => {
    const stored = await transact('readonly');
    if (!stored) return 'empty';
    if (isNativeWrapped(stored) || stored.scope === SILO_NATIVE_WRAP_SCOPE) return await wrap.probe(name, stored) ? 'stored' : 'unreadable';
    return 'unwrapped';
  };
  store.create = envelope => {
    if (invalid(envelope)) return Promise.reject(Error('Only an encrypted native wallet envelope may be stored.'));
    const pinned = structuredClone(envelope);
    return wrap.serial(async () => { const record = await wrap.seal(name, pinned); return strict((current, vault) => { if (current) return false; vault.add(record, 'wallet'); return true; }); });
  };
  store.replace = envelope => {
    if (closed) return Promise.reject(Error('Native wallet store is closed.'));
    if (invalid(envelope)) return Promise.reject(Error('Only an encrypted native wallet envelope may be stored.'));
    const pinned = structuredClone(envelope);
    return wrap.serial(async () => {
      const stored = await transact('readonly'), current = await wrap.open(name, stored);
      if (!current || current.address !== pinned.address) throw Error('Native wallet storage failed.');
      return swap(stored, await wrap.seal(name, pinned));
    });
  };
  store.remove = () => wrap.serial(() => strict((current, vault) => { vault.delete('wallet'); return true; }));
  return store;
}
