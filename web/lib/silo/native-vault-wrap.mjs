/** OPTIONAL device-bound wrapping of records that are ALREADY sealed with the passphrase (docs/silo-android/VAULT_WRAP.md).
 *
 * Used only inside the Silo phone apps, whose shell installs `globalThis.__SILO_NATIVE_VAULT__` before the page runs:
 *   { version: 1, platform: 'android' | 'ios', wrap(name, base64): Promise<base64>, unwrap(name, base64): Promise<base64> }
 * The native side encrypts with platform AES-256-GCM under a key that never leaves the device keystore (Android Keystore, iOS
 * Keychain this-device-only) and authenticates `name` as associated data, so a wrapped record moved to another name fails.
 * No new cryptography, no KDF, no change to the passphrase envelope: the wrapped bytes are the JSON of the stored envelope,
 * unchanged, and unwrapping returns it exactly. The passphrase is still required to open it.
 *
 * Without the bridge (every web browser) siloNativeVaultWrap() returns null and the stores keep their original code path.
 *
 * Stored shape when wrapped: { scope: 'silo-native-wrap-v1', name, generation, wrapped: [part, ...] }. The record's UTF-8 JSON is cut
 * into parts of at most 4 MiB (a large Monero wallet file never crosses the bridge as one message). Every write draws a fresh random
 * generation id, and part i of n is wrapped under the native name `${name}#${generation}:${i}of${n}`, so dropping, adding, reordering or
 * moving a part fails authentication, and so does mixing parts of two writes of the same record. Each part is base64 of
 * version 1 || IV || ciphertext || tag.
 *
 * Memory: a write keeps the UTF-8 bytes and the wrapped parts, and checks each part on its own right after wrapping it (the bytes the
 * device returns must equal the bytes sent), never a second whole copy. A read decodes the parts one by one into the JSON text.
 * A record without that scope is an older unwrapped record: it is still read as before, and the stores migrate it in place only
 * after the wrapped copy was verified to open back to the same bytes.
 *
 * Transport: when the bridge offers byte methods and reports transport() === 'binary' (Android WebViews with array buffer
 * messages), parts cross the bridge as raw bytes instead of base64 text. Only the transport changes: the same native operations,
 * the same generation-qualified names, the same stored base64 strings, the same read-back equality check; a record written over
 * either transport opens over the other. */
export const SILO_NATIVE_WRAP_SCOPE = 'silo-native-wrap-v1';
const NAME = /^[A-Za-z0-9._:/+=-]{1,180}$/, GENERATION = /^[0-9a-f]{32}$/;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
// The first part is small, so the device can confirm it opens a record (occupancy) without unwrapping a whole Monero wallet file.
// OVERHEAD: version byte, IV and tag around each wrapped part (the format above).
const OVERHEAD = 1 + 12 + 16, FIRST_PART_BYTES = 64 * 1024, PART_BYTES = 4 * 1024 * 1024, MAX_PARTS = 64, MAX_PART_TEXT = 8 * 1024 * 1024;
const partCount = length => length <= FIRST_PART_BYTES ? 1 : 1 + Math.ceil((length - FIRST_PART_BYTES) / PART_BYTES);
const partRange = index => index === 0 ? [0, FIRST_PART_BYTES] : [FIRST_PART_BYTES + (index - 1) * PART_BYTES, FIRST_PART_BYTES + index * PART_BYTES];
const partName = (name, generation, index, count) => `${name}#${generation}:${index}of${count}`;
const fail = (message, reason, cause) => Object.assign(Error(message), { siloNativeWrap: reason, cause });
const encoder = new TextEncoder();
const b64 = bytes => { let raw = ''; for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(raw); };
const unb64 = text => { let raw; try { raw = atob(text); } catch (error) { throw fail('Device storage protection returned damaged data.', 'encoding', error); } const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; };
const freshGeneration = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const adapters = new WeakMap();
// Transport outcomes that say nothing about whether this device can open the record.
const RETRYABLE = new Set(['busy', 'timeout', 'navigation', 'malformed', 'failed', 'unsupported', 'native']);

/** True for a record in the wrapped shape (exactly these four fields). */
export function isNativeWrapped(value) {
  return Boolean(value) && typeof value === 'object' && value.scope === SILO_NATIVE_WRAP_SCOPE && Object.keys(value).length === 4
    && typeof value.name === 'string' && typeof value.generation === 'string' && GENERATION.test(value.generation)
    && Array.isArray(value.wrapped) && value.wrapped.length >= 1 && value.wrapped.length <= MAX_PARTS && value.wrapped.every(part => typeof part === 'string');
}

/** The adapter for this page's bridge, or null when there is none (the web). One adapter, and so one queue, per bridge. */
export function siloNativeVaultWrap(runtime = globalThis) {
  const bridge = runtime?.__SILO_NATIVE_VAULT__;
  if (!bridge || bridge.version !== 1 || typeof bridge.wrap !== 'function' || typeof bridge.unwrap !== 'function') return null;
  let adapter = adapters.get(bridge);
  if (!adapter) { adapter = createNativeVaultWrap(bridge); adapters.set(bridge, adapter); }
  return adapter;
}

export function createNativeVaultWrap(bridge) {
  // Every store operation that writes runs through ONE queue, so a slow wrap can never let a later write commit first.
  let queue = Promise.resolve();
  const serial = operation => { const run = queue.then(operation, operation); queue = run.then(() => {}, () => {}); return run; };
  const checkName = name => { if (typeof name !== 'string' || !NAME.test(name)) throw fail('Device storage protection refused this record.', 'name'); };
  const nativeText = (text, reason) => { if (typeof text !== 'string' || !text.length || text.length > MAX_PART_TEXT || !B64.test(text)) throw fail('Device storage protection returned damaged data.', reason); return text; };
  // Non-secret counters only (no names, no data): bridge calls, parts and milliseconds, for measuring on a device.
  const stats = { wrapCalls: 0, unwrapCalls: 0, binaryCalls: 0, bridgeMs: 0, lastOpen: null, lastSeal: null, lastProbe: null };
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  // Chosen per call, so a debug-build switch takes effect at once; parts are self-contained, so a record may mix both.
  const binary = () => typeof bridge.transport === 'function' && typeof bridge.wrapBytes === 'function' && typeof bridge.unwrapBytes === 'function' && bridge.transport() === 'binary';
  const bytesOut = (value, expected) => { if (!(value instanceof Uint8Array) || value.length !== expected) throw fail('Device storage protection returned damaged data.', 'unwrap'); return value; };
  const callBytes = async (op, name, bytes) => { const started = now(); try { return await bridge[op === 'wrap' ? 'wrapBytes' : 'unwrapBytes'](name, bytes); } catch (error) { throw fail(op === 'wrap' ? 'This device could not protect the wallet copy, so nothing was saved.' : 'This device could not open its protected wallet copy.', error?.siloNativeWrap ?? 'native', error); } finally { stats[op === 'wrap' ? 'wrapCalls' : 'unwrapCalls']++; stats.binaryCalls++; stats.bridgeMs += now() - started; } };
  // One part, opened: the plaintext bytes, over whichever transport is current.
  const openPart = async (native, stored) => {
    if (binary()) { const sealed = unb64(nativeText(stored, 'stored')); return bytesOut(await callBytes('unwrap', native, sealed), sealed.length - OVERHEAD); }
    return unb64(nativeText(await call('unwrap', native, nativeText(stored, 'stored')), 'unwrap'));
  };
  const call = async (op, name, data) => { const started = now(); try { return await bridge[op](name, data); } catch (error) { throw fail(op === 'wrap' ? 'This device could not protect the wallet copy, so nothing was saved.' : 'This device could not open its protected wallet copy.', error?.siloNativeWrap ?? 'native', error); } finally { stats[op === 'wrap' ? 'wrapCalls' : 'unwrapCalls']++; stats.bridgeMs += now() - started; } };
  return {
    serial,
    stats: () => ({ ...stats }),
    /** Occupancy without opening the record: shape, name binding and part count, then ONE small native check (the first part, at most
     * 64 KiB for records written by this version) that this device's key opens this record's generation. Never the whole record. */
    async probe(name, stored) {
      const started = now();
      try {
        if (!isNativeWrapped(stored) || stored.name !== name || !NAME.test(name)) return false;
        const count = stored.wrapped.length, first = await openPart(partName(name, stored.generation, 0, count), stored.wrapped[0]);
        return first.length > 0 && first[0] === 0x7b;   // the record's JSON starts with "{"
      } catch (error) {
        // Contention or a lost answer (busy, timeout, navigation, a malformed or generic native failure) proves nothing about the
        // record: it throws, so the UI says "could not be checked", never "unreadable". Only a real authentication / key / data
        // failure (tampered, invalid, damaged) reads as false.
        if (RETRYABLE.has(error?.siloNativeWrap)) throw error;
        return false;
      } finally { stats.lastProbe = { parts: 1, ms: Math.round(now() - started) }; }
    },
    /** Wraps a JSON-safe value for `name` under a fresh generation. Each part is opened again right away and must come back identical,
     * so nothing that cannot be read is ever stored. */
    async seal(name, value) {
      checkName(name);
      let text = JSON.stringify(value);
      const bytes = typeof text === 'string' ? encoder.encode(text) : null; text = null;
      if (!bytes || !bytes.length || partCount(bytes.length) > MAX_PARTS) throw fail('Device storage protection refused this record.', 'size');
      const started = now(), generation = freshGeneration(), count = partCount(bytes.length), wrapped = [];
      for (let index = 0; index < count; index++) {
        const [from, to] = partRange(index), native = partName(name, generation, index, count);
        if (binary()) {
          // The exact part (a view into the record's bytes); the bridge copies only that range into its frame.
          const sent = bytes.subarray(from, Math.min(to, bytes.length)), sealed = await callBytes('wrap', native, sent);
          if (!(sealed instanceof Uint8Array) || sealed.length !== sent.length + OVERHEAD || sealed[0] !== 1) throw fail('Device storage protection returned damaged data.', 'wrap');
          const back = bytesOut(await callBytes('unwrap', native, sealed), sent.length);
          for (let i = 0; i < sent.length; i++) if (back[i] !== sent[i]) throw fail('Device storage protection could not be verified, so nothing was saved.', 'verify');
          wrapped.push(b64(sealed));
          continue;
        }
        const sent = b64(bytes.subarray(from, to));
        const part = nativeText(await call('wrap', native, sent), 'wrap');
        if (nativeText(await call('unwrap', native, part), 'unwrap') !== sent) throw fail('Device storage protection could not be verified, so nothing was saved.', 'verify');
        wrapped.push(part);
      }
      stats.lastSeal = { parts: count, ms: Math.round(now() - started) };
      return { scope: SILO_NATIVE_WRAP_SCOPE, name, generation, wrapped };
    },
    /** The stored value for `name`: an older unwrapped record is returned as it is; a wrapped one must open under this name or this throws (never "empty"). */
    async open(name, stored) {
      if (stored === undefined || stored === null || typeof stored !== 'object') return stored;
      if (!isNativeWrapped(stored)) { if (Object.hasOwn(stored, 'scope') && stored.scope === SILO_NATIVE_WRAP_SCOPE) throw fail('This protected wallet copy is damaged.', 'shape'); return stored; }
      checkName(name);
      if (stored.name !== name) throw fail('This protected wallet copy belongs to a different record.', 'binding');
      const started = now(), decoder = new TextDecoder('utf-8', { fatal: true }), count = stored.wrapped.length, pieces = [];
      try {
        for (let index = 0; index < count; index++) {
          const plain = await openPart(partName(name, stored.generation, index, count), stored.wrapped[index]);
          pieces.push(decoder.decode(plain, { stream: index < count - 1 }));
        }
      } catch (error) { if (error?.siloNativeWrap) throw error; throw fail('Device storage protection returned damaged data.', 'unwrap', error); }
      stats.lastOpen = { parts: count, ms: Math.round(now() - started) };
      try { return JSON.parse(pieces.join('')); } catch (error) { throw fail('Device storage protection returned damaged data.', 'unwrap', error); }
    },
  };
}

/** Same JSON text: used to compare a stored record with the one read before a replace (compare-and-swap). */
export const sameStoredRecord = (a, b) => a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b);
