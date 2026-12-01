/** The binary transport of the vault bridge: shell.js (silo-vault-wrap block) in a VM, driven by the real adapter
 * (lib/silo/native-vault-wrap.mjs), against a fake native side that follows SiloVaultWrap.kt's frame (VaultFrame) and wraps with
 * AES-256-GCM under the same generation-qualified names. Covers the frame bytes (the same golden vector as the JVM test), text and
 * binary reading each other's records, the old-WebView fallback, tamper / reorder / generation mismatch, malformed answers,
 * navigation, timeout, and memory (exact frame sizes, one frame in flight). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createNativeVaultWrap } from '../lib/silo/native-vault-wrap.mjs';

const source = readFileSync(new URL('../apps/silo-android/android/app/src/main/assets/shell.js', import.meta.url), 'utf8').replace('__SILO_INFO__', '{"platform":"android"}');
// Request frame for wrap('a#b:0of1', [1,2,3]) as the first call, with the document token replaced by 00..0f (SiloVaultFrameTest.kt).
const GOLDEN = '0101000102030405060708090a0b0c0d0e0f000000010008612362' + '3a306f6631' + '00000003010203';
const hex = bytes => Buffer.from(bytes).toString('hex');
const aad = name => new TextEncoder().encode('silo-vault-wrap-v1\u0000' + name);
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

/** A native side for both transports. Options: hold (keep binary replies until released), mangle (rewrite a binary reply), silent. */
async function nativeSide() {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const target = new EventTarget(), side = { strings: 0, frames: [], inFlight: 0, maxInFlight: 0, held: [], hold: false, mangle: null, silent: false };
  const seal = async (op, name, payload) => {
    if (op === 1) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(name) }, key, payload)); const out = new Uint8Array(13 + ct.length); out[0] = 1; out.set(iv, 1); out.set(ct, 13); return { status: 0, out }; }
    try { return { status: 0, out: new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(1, 13), additionalData: aad(name) }, key, payload.subarray(13))) }; } catch { return { status: 2, out: new Uint8Array(0) }; }
  };
  const deliver = data => target.dispatchEvent(Object.assign(new Event('message'), { data }));
  side.release = () => { const held = side.held.splice(0); held.forEach(deliver); };
  side.port = {
    addEventListener: target.addEventListener.bind(target),
    postMessage(data) {
      if (typeof data === 'string') {
        side.strings++;
        const m = JSON.parse(data);
        void seal(m.op === 'wrap' ? 1 : 2, m.name, Uint8Array.from(Buffer.from(m.data, 'base64'))).then(({ status, out }) => deliver(JSON.stringify(status === 0 ? { id: m.id, ok: true, data: Buffer.from(out).toString('base64') } : { id: m.id, ok: false, error: 'tampered' })));
        return;
      }
      assert.ok(data instanceof ArrayBuffer, 'binary frames are ArrayBuffers');
      const f = new Uint8Array(data), v = new DataView(data); side.frames.push(data.byteLength);
      side.inFlight++; side.maxInFlight = Math.max(side.maxInFlight, side.inFlight);
      const n = v.getUint16(22), name = Buffer.from(f.subarray(24, 24 + n)).toString('ascii'), length = v.getUint32(24 + n);
      assert.equal(data.byteLength, 28 + n + length, 'the frame is exactly header + name + payload');
      void seal(f[1], name, f.slice(28 + n)).then(({ status, out }) => {
        side.inFlight--;
        if (side.silent) return;
        let reply = new Uint8Array(47 + out.length); reply[0] = 1; reply[1] = f[1]; reply[2] = status; reply.set(f.subarray(2, 18), 3); reply.set(f.subarray(18, 22), 19);
        new DataView(reply.buffer).setUint32(43, out.length); reply.set(out, 47);
        if (side.mangle) reply = side.mangle(reply);
        if (side.hold) side.held.push(reply.buffer); else deliver(reply.buffer);
      });
    },
  };
  return side;
}

/** shell.js with `transport` as SiloVaultWrap.register advertises it; 60 s timers are held for the test to fire. */
function shell(port, transport) {
  const page = new EventTarget(), storage = new Map(), long = [];
  const context = vm.createContext({ console, Blob, Event, CustomEvent, btoa, atob, JSON, Error, Map, Promise, Object, Uint8Array, ArrayBuffer, DataView, String, Date, Array, Math, crypto: globalThis.crypto,
    setTimeout: (fn, ms) => { if (ms >= 60000) { const t = { fn, cleared: false }; long.push(t); return t; } return setTimeout(fn, ms); },
    clearTimeout: t => { if (t && typeof t === 'object' && 'cleared' in t) t.cleared = true; else clearTimeout(t); },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, HTMLAnchorElement: class {}, navigator: {}, document: { addEventListener() {} },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    SiloAndroid: { postMessage() {}, addEventListener() {} }, SiloVaultNative: port, addEventListener: page.addEventListener.bind(page), dispatchEvent: page.dispatchEvent.bind(page) });
  context.globalThis = context; vm.runInContext(source, context);
  if (transport) Object.defineProperty(context, '__SILO_VAULT_TRANSPORT__', { value: Object.freeze(transport) });
  const fireTimeouts = () => long.splice(0).forEach(t => { if (!t.cleared) t.fn(); });
  return { context, page, bridge: context.__SILO_NATIVE_VAULT__, fireTimeouts };
}
const record = size => ({ zone: 'xmr', network: 'stagenet', ciphertext: 'Q'.repeat(size) });
const NAME = 'grain-silo-research-v1/envelopes/xmr:stagenet';

test('frame: the request bytes are the golden vector (version, op, token, id, name, length, payload), from the exact view', async () => {
  const native = await nativeSide(), { bridge } = shell(native.port, { version: 1, binary: true, debug: false });
  let captured; const post = native.port.postMessage; native.port.postMessage = data => { captured = new Uint8Array(data.slice(0)); post.call(native.port, data); };
  const backing = new Uint8Array(1 << 20); backing.set([1, 2, 3], 5000);
  const sealed = await bridge.wrapBytes('a#b:0of1', backing.subarray(5000, 5003));
  assert.equal(captured.length, 28 + 8 + 3, 'only the view range is sent, never the 1 MiB backing buffer');
  captured.set(Array.from({ length: 16 }, (_, i) => i), 2);
  assert.equal(hex(captured), GOLDEN);
  assert.equal(sealed.length, 3 + 29); assert.equal(sealed[0], 1);
  assert.deepEqual([...await bridge.unwrapBytes('a#b:0of1', sealed)], [1, 2, 3]);
});

test('cross-read: a record written over text opens over binary and the other way round, multi-part, same stored format', { timeout: 60000 }, async () => {
  const native = await nativeSide(), { context, bridge } = shell(native.port, { version: 1, binary: true, debug: true }), adapter = createNativeVaultWrap(bridge);
  const value = record(9 * 1024 * 1024);
  assert.equal(context.__SILO_NATIVE_VAULT_TRANSPORT__('text'), 'text');
  const viaText = await adapter.seal(NAME, value), framesBefore = native.frames.length;
  assert.equal(framesBefore, 0, 'text mode posts no frames');
  assert.equal(context.__SILO_NATIVE_VAULT_TRANSPORT__('binary'), 'binary');
  assert.deepEqual(await adapter.open(NAME, viaText), value);
  assert.equal(await adapter.probe(NAME, viaText), true);
  const stringsBefore = native.strings, viaBinary = await adapter.seal(NAME, value);
  assert.equal(native.strings, stringsBefore, 'binary mode posts no text messages');
  assert.equal(viaBinary.wrapped.length, viaText.wrapped.length);
  for (const part of viaBinary.wrapped) { const raw = Buffer.from(part, 'base64'); assert.equal(raw[0], 1); assert.equal(raw.toString('base64'), part, 'stored parts are the same v1 base64 strings'); }
  context.__SILO_NATIVE_VAULT_TRANSPORT__('text');
  assert.deepEqual(await adapter.open(NAME, viaBinary), value);
  context.__SILO_NATIVE_VAULT_TRANSPORT__('auto');
  assert.equal(bridge.transport(), 'binary');
  assert.ok(adapter.stats().binaryCalls > 0);
});

test('old WebView: no array buffer messages means text only; the byte methods refuse before anything is sent; no debug switch', async () => {
  for (const transport of [undefined, { version: 1, binary: false, debug: false }]) {
    const native = await nativeSide(), { context, bridge } = shell(native.port, transport), adapter = createNativeVaultWrap(bridge);
    assert.equal(bridge.transport(), 'text');
    const value = record(100000), stored = await adapter.seal(NAME, value);
    assert.deepEqual(await adapter.open(NAME, stored), value);
    assert.equal(native.frames.length, 0); assert.ok(native.strings > 0);
    await assert.rejects(bridge.wrapBytes('a#b:0of1', new Uint8Array([1])), error => error.siloNativeWrap === 'unsupported');
    assert.equal(native.frames.length, 0);
    assert.throws(() => context.__SILO_NATIVE_VAULT_TRANSPORT__('binary'), /debug/);
  }
});

test('tamper, reorder and generation mismatch fail over binary exactly as over text', { timeout: 60000 }, async () => {
  const native = await nativeSide(), { bridge } = shell(native.port, { version: 1, binary: true, debug: false }), adapter = createNativeVaultWrap(bridge);
  const value = record(5 * 1024 * 1024), stored = await adapter.seal(NAME, value);
  assert.equal(stored.wrapped.length, 3);
  const flipped = Buffer.from(stored.wrapped[1], 'base64'); flipped[40] ^= 1;
  const cases = { tamper: { ...stored, wrapped: [stored.wrapped[0], flipped.toString('base64'), stored.wrapped[2]] },
    reorder: { ...stored, wrapped: [stored.wrapped[0], stored.wrapped[2], stored.wrapped[1]] },
    generation: { ...stored, generation: 'f'.repeat(32) } };
  for (const [label, damaged] of Object.entries(cases)) await assert.rejects(adapter.open(NAME, damaged), error => error.siloNativeWrap === 'tampered', label);
  assert.equal(await adapter.probe(NAME, cases.generation), false);
  assert.equal(native.strings, 0, 'never a fallback to text');
});

test('malformed answers fail the call: wrong length, token, op or declared size; no retry and no fallback to text', async () => {
  const mangles = {
    length: r => r.subarray(0, r.length - 1).slice(),
    token: r => { r[5] ^= 1; return r; },
    op: r => { r[1] = 2; return r; },
    declared: r => { new DataView(r.buffer).setUint32(43, 1); return r; },
    status: r => { r[2] = 9; return r; },
  };
  for (const [label, mangle] of Object.entries(mangles)) {
    const native = await nativeSide(), { bridge } = shell(native.port, { version: 1, binary: true, debug: false });
    native.mangle = mangle;
    await assert.rejects(bridge.wrapBytes('a#b:0of1', new Uint8Array([1, 2, 3])), error => ['malformed', 'failed'].includes(error.siloNativeWrap), label);
    assert.equal(native.frames.length, 1, `${label}: one frame, no retry`); assert.equal(native.strings, 0, `${label}: no fallback`);
  }
});

test('navigation: open calls fail at pagehide and a late answer is dropped; the next call works', async () => {
  const native = await nativeSide(), { page, bridge } = shell(native.port, { version: 1, binary: true, debug: false });
  native.hold = true;
  const first = bridge.wrapBytes('a#b:0of1', new Uint8Array([1, 2, 3]));
  await tick(20);
  page.dispatchEvent(new Event('pagehide'));
  await assert.rejects(first, error => error.siloNativeWrap === 'navigation');
  native.hold = false; native.release();                       // the late answer of the old document
  const second = await bridge.wrapBytes('a#b:0of1', new Uint8Array([4, 5]));
  assert.equal(second.length, 2 + 29);
  assert.deepEqual([...await bridge.unwrapBytes('a#b:0of1', second)], [4, 5]);
});

test('timeout: no answer in 60 s fails the call, a later answer is dropped, nothing is sent twice', async () => {
  const native = await nativeSide(), { bridge, fireTimeouts } = shell(native.port, { version: 1, binary: true, debug: false });
  native.hold = true;
  const call = bridge.unwrapBytes('a#b:0of1', new Uint8Array(40));
  await tick(20); fireTimeouts();
  await assert.rejects(call, error => error.siloNativeWrap === 'timeout');
  native.hold = false; native.release();
  assert.equal(native.frames.length, 1);
  const next = await bridge.wrapBytes('a#b:0of1', new Uint8Array([7]));
  assert.equal(next.length, 30);
});

test('memory: every frame is exactly one part, one frame in flight across concurrent callers, oversize refused before sending', { timeout: 120000 }, async () => {
  const native = await nativeSide(), { bridge } = shell(native.port, { version: 1, binary: true, debug: false }), adapter = createNativeVaultWrap(bridge);
  const [a, b] = await Promise.all([adapter.seal(NAME, record(9 * 1024 * 1024)), adapter.seal(NAME.replace('xmr', 'xmx'), record(3 * 1024 * 1024))]);
  assert.equal(native.maxInFlight, 1, 'one frame in flight across both callers');
  const nameLength = `${NAME}#${a.generation}:0of${a.wrapped.length}`.length;
  assert.ok(native.frames.every(size => size <= 28 + nameLength + 4 * 1024 * 1024 + 29), 'no frame is larger than one part');
  assert.ok(Math.max(...native.frames) > 4 * 1024 * 1024 && Math.max(...native.frames) < 4 * 1024 * 1024 + 29 + 28 + nameLength + 1);
  assert.equal(a.wrapped.length, 4); assert.equal(b.wrapped.length, 2);
  const sent = native.frames.length;
  await assert.rejects(bridge.wrapBytes('a#b:0of1', new Uint8Array(4 * 1024 * 1024 + 1)), error => error.siloNativeWrap === 'invalid');
  await assert.rejects(bridge.unwrapBytes('a#b:0of1', new Uint8Array(29)), error => error.siloNativeWrap === 'invalid');
  await assert.rejects(bridge.wrapBytes('bad name', new Uint8Array(1)), error => error.siloNativeWrap === 'invalid');
  assert.equal(native.frames.length, sent, 'refused before any frame was sent');
  // A tiny view of a 64 MiB buffer sends a frame of a few dozen bytes.
  const big = new Uint8Array(64 * 1024 * 1024); let size = 0; const post = native.port.postMessage; native.port.postMessage = data => { size = data.byteLength; post.call(native.port, data); };
  await bridge.wrapBytes('a#b:0of1', big.subarray(10, 26));
  assert.equal(size, 28 + 8 + 16);
});

test('navigation with two callers: the pending one and the one still queued both fail; the queued one is never allocated or sent', async () => {
  const native = await nativeSide(), { page, bridge } = shell(native.port, { version: 1, binary: true, debug: false });
  native.hold = true;
  const first = bridge.wrapBytes('a#b:0of1', new Uint8Array([1])), second = bridge.wrapBytes('a#b:0of1', new Uint8Array([2]));
  await tick(20);
  assert.equal(native.frames.length, 1, 'one frame out, the second call is queued');
  page.dispatchEvent(new Event('pagehide'));
  const outcomes = await Promise.allSettled([first, second]);
  assert.deepEqual(outcomes.map(o => o.status === 'rejected' && o.reason.siloNativeWrap), ['navigation', 'navigation']);
  await tick(20);
  assert.equal(native.frames.length, 1, 'the old document queued work never reached the device');
  native.hold = false; native.release();
  assert.equal((await bridge.wrapBytes('a#b:0of1', new Uint8Array([3]))).length, 30, 'the new document works');
});

/** One native side for several documents, as in one app process: a single worker, process-wide admission of two frames (one per
 * document across a reload, VaultAdmission in SiloVaultWrap.kt), and an explicit busy frame beyond that. `block` holds the worker. */
async function processNative() {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  let held = 0, queue = Promise.resolve(), gate = null;
  const side = { frames: 0, busy: 0, block() { let open; gate = new Promise(r => { open = r; }); return () => { gate = null; open(); }; } };
  side.connect = () => {
    const target = new EventTarget(), deliver = data => target.dispatchEvent(Object.assign(new Event('message'), { data }));
    return { addEventListener: target.addEventListener.bind(target), postMessage(data) {
      if (held >= 2) { side.busy++; const busy = new Uint8Array(47); busy[0] = 1; busy[2] = 4; queueMicrotask(() => deliver(busy.buffer)); return; }
      held++; side.frames++; const f = new Uint8Array(data.slice(0)), v = new DataView(f.buffer), n = v.getUint16(22), name = Buffer.from(f.subarray(24, 24 + n)).toString('ascii'), payload = f.slice(28 + n);
      const waitFor = gate;
      queue = queue.then(async () => {
        if (waitFor) await waitFor;
        let status = 0, out = new Uint8Array(0);
        if (f[1] === 1) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(name) }, key, payload)); out = new Uint8Array(13 + ct.length); out[0] = 1; out.set(iv, 1); out.set(ct, 13); }
        else { try { out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(1, 13), additionalData: aad(name) }, key, payload.subarray(13))); } catch { status = 2; } }
        const reply = new Uint8Array(47 + out.length); reply[0] = 1; reply[1] = f[1]; reply[2] = status; reply.set(f.subarray(2, 18), 3); reply.set(f.subarray(18, 22), 19); new DataView(reply.buffer).setUint32(43, out.length); reply.set(out, 47);
        held--; deliver(reply.buffer);
      });
    } };
  };
  return side;
}

test('two documents: a new document occupancy probe sent before the old document work ends is answered, never a false unreadable', { timeout: 60000 }, async () => {
  const native = await processNative(), transport = { version: 1, binary: true, debug: false };
  const old = shell(native.connect(), transport), oldAdapter = createNativeVaultWrap(old.bridge);
  const stored = await oldAdapter.seal(NAME, record(200000));
  // The old document starts a slow cipher, then the page reloads (or the activity is recreated) before it ends.
  const open = native.block();
  const oldWork = oldAdapter.open(NAME, stored).catch(error => error);
  await tick(20);
  old.page.dispatchEvent(new Event('pagehide'));
  const fresh = shell(native.connect(), transport), freshAdapter = createNativeVaultWrap(fresh.bridge);
  const probe = freshAdapter.probe(NAME, stored);
  await tick(20);
  assert.equal(native.busy, 0, 'the new document frame was admitted, not dropped or refused');
  open();
  assert.equal(await probe, true, 'the probe answers once the old work ends: stored, not unreadable');
  assert.equal((await oldWork).siloNativeWrap, 'navigation');
  // Contention beyond the bound is an explicit busy, which the probe reports as "could not be checked" (it throws), never false.
  const reopen = native.block();
  const third = shell(native.connect(), transport), fourth = shell(native.connect(), transport), fifth = shell(native.connect(), transport);
  const held = [createNativeVaultWrap(third.bridge).probe(NAME, stored), createNativeVaultWrap(fourth.bridge).probe(NAME, stored)];
  await tick(20);
  await assert.rejects(createNativeVaultWrap(fifth.bridge).probe(NAME, stored), error => error.siloNativeWrap === 'busy');
  assert.equal(native.busy, 1);
  reopen();
  assert.deepEqual(await Promise.all(held), [true, true]);
  // A real authentication failure still reads as unreadable (false).
  assert.equal(await freshAdapter.probe(NAME, { ...stored, generation: 'e'.repeat(32) }), false);
});

test('probe: a timeout or a malformed answer throws (could not be checked); tampered reads false', async () => {
  const native = await nativeSide(), { bridge, fireTimeouts } = shell(native.port, { version: 1, binary: true, debug: false }), adapter = createNativeVaultWrap(bridge);
  const stored = await adapter.seal(NAME, record(1000));
  native.hold = true; const timed = adapter.probe(NAME, stored); await tick(20); fireTimeouts();
  await assert.rejects(timed, error => error.siloNativeWrap === 'timeout');
  native.hold = false; native.release();
  native.mangle = r => { r[5] ^= 1; return r; };
  await assert.rejects(adapter.probe(NAME, stored), error => error.siloNativeWrap === 'malformed');
  native.mangle = null;
  const flipped = Buffer.from(stored.wrapped[0], 'base64'); flipped[30] ^= 1;
  assert.equal(await adapter.probe(NAME, { ...stored, wrapped: [flipped.toString('base64')] }), false);
});
