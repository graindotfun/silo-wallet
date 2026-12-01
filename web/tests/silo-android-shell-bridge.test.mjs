/** apps/silo-android/.../assets/shell.js in a VM with fake native ports: the chunked save with its acknowledgement (one result per
 * operation id, nothing reported as saved before the native side says so) and the vault wrap bridge (answers by id, errors reject, read-only). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const source = readFileSync(new URL('../apps/silo-android/android/app/src/main/assets/shell.js', import.meta.url), 'utf8').replace('__SILO_INFO__', '{"platform":"android"}');
function port(onPost) {
  const target = new EventTarget(), sent = [];
  return { sent, addEventListener: target.addEventListener.bind(target), reply(data) { target.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(data) })); },
    postMessage(text) { const message = JSON.parse(text); sent.push(message); onPost?.(message, this); } };
}
function shell({ android, vault } = {}) {
  class HTMLAnchorElement { constructor() { this.attrs = {}; } hasAttribute(name) { return name in this.attrs; } getAttribute(name) { return this.attrs[name] ?? null; } click() { clicked.push(this); } }
  const page = new EventTarget(), clicked = [];
  const context = vm.createContext({ console, setTimeout, clearTimeout, Blob, Event, CustomEvent, btoa, JSON, Error, Map, Promise, Object, Uint8Array, String, Date, Array, Math, crypto: globalThis.crypto,
    URL: { createObjectURL: () => `blob:test/${Math.random()}`, revokeObjectURL() {} }, HTMLAnchorElement, navigator: {}, document: { addEventListener() {} },
    SiloAndroid: android, SiloVaultNative: vault, addEventListener: page.addEventListener.bind(page), dispatchEvent: page.dispatchEvent.bind(page) });
  context.globalThis = context; vm.runInContext(source, context);
  const anchor = (blob, name, attrs = {}) => { const a = new HTMLAnchorElement(); a.href = context.URL.createObjectURL(blob); a.download = name; Object.assign(a.attrs, { download: name }, attrs); return a; };
  return { context, page, anchor, clicked };
}
const events = page => { const seen = []; page.addEventListener('silo-native-save', e => seen.push(e.detail)); return seen; };
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
/** A native side that follows the protocol: acks begin and every chunk after a short delay, checks order, size and hash at the end. */
function nativeSaver({ outcome = 'saved', failAfterChunk = -1, ackDelay = 2 } = {}) {
  const state = { chunks: [], inFlight: 0, maxInFlight: 0, begin: null, checked: null };
  const android = port((m, self) => {
    if (m.method === 'save-begin') { state.begin = m; setTimeout(() => self.reply({ method: 'save-ack', id: m.id, index: -1 }), ackDelay); }
    if (m.method === 'save-chunk') {
      state.inFlight++; state.maxInFlight = Math.max(state.maxInFlight, state.inFlight); state.chunks.push(m);
      if (sha(Buffer.from(m.data, 'base64')) !== m.sha256) state.badChunkHash = true;
      setTimeout(() => { state.inFlight--; if (m.index === failAfterChunk) self.reply({ method: 'save-result', id: m.id, status: 'failed', reason: 'size' }); else self.reply({ method: 'save-ack', id: m.id, index: m.index }); }, ackDelay);
    }
    if (m.method === 'save-end') {
      const bytes = Buffer.concat(state.chunks.map(c => Buffer.from(c.data, 'base64')));
      state.checked = { size: bytes.length === state.begin.size, sha: !state.badChunkHash, order: state.chunks.every((c, i) => c.index === i), bytes, sha256: sha(bytes) };
      setTimeout(() => self.reply({ method: 'save-result', id: m.id, status: outcome, reason: outcome }), ackDelay);
    }
  });
  return { android, state };
}

test('chunker: a large file goes in acknowledged 512 KiB chunks, one in flight, each with its own SHA-256', async () => {
  const { android, state } = nativeSaver(), { context, page } = shell({ android }), seen = events(page);
  const bytes = new Uint8Array(1300 * 1024).map((_, i) => (i * 31) & 255), blob = new Blob([bytes], { type: 'application/json' });
  const result = await context.__SILO_NATIVE_SAVE__.save('blob:test/never-made-here', 'silo-backup.json');
  assert.equal(result.status, 'failed', 'an unknown URL is never saved'); assert.equal(android.sent.length, 0);
  assert.equal(seen.length, 1); assert.equal(seen[0].status, 'failed'); seen.length = 0;
  const known = context.URL.createObjectURL(blob);   // the shell remembers blobs made through its URL.createObjectURL wrapper
  const done = context.__SILO_NATIVE_SAVE__.save(known, 'silo-backup.json');
  await tick(1); assert.deepEqual(seen, [], 'nothing is reported before the native side answers');
  assert.deepEqual({ ...(await done) }, { status: 'saved', reason: 'saved' });
  assert.equal(state.begin.size, bytes.length); assert.equal(state.begin.chunks, 3); assert.equal(state.begin.sha256, undefined, 'no whole-file hash: the page never reads the whole file at once'); assert.equal(state.begin.name, 'silo-backup.json');
  assert.equal(state.checked.sha256, sha(bytes));
  assert.deepEqual(state.chunks.map(c => Buffer.from(c.data, 'base64').length), [512 * 1024, 512 * 1024, 276 * 1024]);
  assert.equal(state.maxInFlight, 1, 'the next chunk waits for the previous acknowledgement');
  assert.deepEqual([state.checked.size, state.checked.sha, state.checked.order], [true, true, true]);
  assert(Buffer.from(bytes).equals(state.checked.bytes));
  assert.equal(seen.length, 1); assert.equal(seen[0].status, 'saved'); assert.equal(android.sent.filter(m => m.method === 'save-end').length, 1);
});

test('chunker: cancel, a native failure midway, too large, busy and unknown statuses never read as saved', async () => {
  const cancel = nativeSaver({ outcome: 'cancelled' }), one = shell({ android: cancel.android });
  assert.equal((await one.context.__SILO_NATIVE_SAVE__.save(one.context.URL.createObjectURL(new Blob(['{"sealed":1}'])), 'b.json')).status, 'cancelled');
  const midway = nativeSaver({ failAfterChunk: 0 }), two = shell({ android: midway.android });
  const outcome = await two.context.__SILO_NATIVE_SAVE__.save(two.context.URL.createObjectURL(new Blob([new Uint8Array(1100 * 1024)])), 'b.json');
  assert.deepEqual({ ...outcome }, { status: 'failed', reason: 'size' }); assert.equal(midway.state.chunks.length, 1, 'no chunk is sent after the native side ended the operation');
  assert.equal(midway.android.sent.some(m => m.method === 'save-end'), false);
  class Huge extends Blob { get size() { return 256 * 1024 * 1024 + 1; } }
  const huge = nativeSaver(), three = shell({ android: huge.android });
  assert.deepEqual({ ...(await three.context.__SILO_NATIVE_SAVE__.save(three.context.URL.createObjectURL(new Huge(['x'])), 'b.json')) }, { status: 'failed', reason: 'too-large' });
  assert.equal(huge.android.sent.length, 0, 'refused before anything is sent');
  const busyPort = port((m, self) => { if (m.method === 'save-begin') self.reply({ method: 'save-result', id: m.id, status: 'busy', reason: 'busy' }); });
  const four = shell({ android: busyPort });
  assert.equal((await four.context.__SILO_NATIVE_SAVE__.save(four.context.URL.createObjectURL(new Blob(['x'])), 'b.json')).status, 'busy');
  const weird = nativeSaver({ outcome: 'weird' }), five = shell({ android: weird.android }), seen = events(five.page);
  assert.equal((await five.context.__SILO_NATIVE_SAVE__.save(five.context.URL.createObjectURL(new Blob(['x'])), 'b.json')).status, 'failed');
  assert.equal(seen[0].status, 'failed');
  const other = port((m, self) => { if (m.method === 'save-begin') { self.reply({ method: 'save-result', id: 'another-operation', status: 'saved' }); setTimeout(() => self.reply({ method: 'save-result', id: m.id, status: 'cancelled', reason: 'cancelled' }), 5); } });
  const six = shell({ android: other });
  assert.equal((await six.context.__SILO_NATIVE_SAVE__.save(six.context.URL.createObjectURL(new Blob(['x'])), 'b.json')).status, 'cancelled', 'an answer for another operation is ignored');
});

test('anchor clicks: generated downloads go native; links the page handles itself are left alone', async () => {
  const { android, state } = nativeSaver(), { context, anchor, clicked } = shell({ android });
  const blob = new Blob(['{"sealed":true}']);
  const auto = anchor(blob, 'auto.json'); context.HTMLAnchorElement.prototype.click.call(auto); await tick(30);
  assert.equal(state.begin?.name, 'auto.json'); assert.equal(clicked.includes(auto), false, 'the WebView default download never runs');
  const pageLink = anchor(blob, 'page.json', { 'data-silo-native-save': 'page' });
  context.HTMLAnchorElement.prototype.click.call(pageLink); await tick(5);
  assert.equal(clicked.includes(pageLink), true); assert.equal(android.sent.filter(m => m.method === 'save-begin').length, 1);
});

test('vault bridge: answered by id, read-only, native errors reject', async () => {
  const vault = port((message, self) => { if (message.op === 'wrap') self.reply({ id: message.id, ok: true, data: `W${message.data}` }); else if (message.name === 'bad') self.reply({ id: message.id, ok: false, error: 'tampered' }); });
  const { context } = shell({ vault, android: port() }), bridge = context.__SILO_NATIVE_VAULT__;
  assert.equal(bridge.version, 1); assert.equal(bridge.platform, 'android'); assert(Object.isFrozen(bridge));
  assert.throws(() => { context.__SILO_NATIVE_VAULT__ = { version: 1, wrap: async () => 'evil', unwrap: async () => 'evil' }; }, TypeError);
  assert.throws(() => Object.defineProperty(context, '__SILO_NATIVE_VAULT__', { value: {} }), TypeError);
  assert.equal(context.__SILO_NATIVE_VAULT__, bridge, 'page code cannot replace the bridge');
  assert.equal(await bridge.wrap('grain-silo-research-v1/envelopes/xmr:mainnet#0of1', 'QUJD'), 'WQUJD');
  assert.deepEqual(vault.sent.at(-1), { id: 1, op: 'wrap', name: 'grain-silo-research-v1/envelopes/xmr:mainnet#0of1', data: 'QUJD' });
  await assert.rejects(bridge.unwrap('bad', 'QUJD'), error => error.siloNativeWrap === 'tampered');
  await assert.rejects(bridge.wrap(5, 'QUJD'));
});

test('vault bridge without the native port fails closed', async () => {
  const { context } = shell({ android: port() });
  await assert.rejects(context.__SILO_NATIVE_VAULT__.wrap('a', 'QQ=='), /not available/);
});

test('chunker: a realistically large backup (65 MiB, as seen for a combined Monero file) arrives whole, in order, hash-checked', { timeout: 120000 }, async () => {
  const { android, state } = nativeSaver({ ackDelay: 0 }), { context } = shell({ android });
  const bytes = new Uint8Array(65 * 1024 * 1024); for (let i = 0; i < bytes.length; i += 4096) bytes[i] = (i / 4096) & 255;
  const started = Date.now(), result = await context.__SILO_NATIVE_SAVE__.save(context.URL.createObjectURL(new Blob([bytes])), 'silo-combined-backup.json');
  assert.equal(result.status, 'saved'); assert.equal(state.begin.chunks, 130); assert.equal(state.chunks.length, 130); assert.equal(state.maxInFlight, 1);
  assert.deepEqual([state.checked.size, state.checked.sha, state.checked.order], [true, true, true]);
  console.log(`65 MiB through the chunked bridge in ${Date.now() - started} ms (fake native side)`);
});

test('chunker: one save at a time; a second one is busy before anything is read or sent', async () => {
  const { android, state } = nativeSaver({ ackDelay: 5 }), { context } = shell({ android });
  let reads = 0; class Counted extends Blob { slice(...args) { reads++; return super.slice(...args); } }
  const first = context.__SILO_NATIVE_SAVE__.save(context.URL.createObjectURL(new Counted([new Uint8Array(700 * 1024)])), 'a.json');
  const second = await context.__SILO_NATIVE_SAVE__.save(context.URL.createObjectURL(new Counted([new Uint8Array(700 * 1024)])), 'b.json');
  assert.deepEqual({ ...second }, { status: 'busy', reason: 'busy' });
  assert.equal((await first).status, 'saved'); assert.equal(state.begin.name, 'a.json'); assert.equal(reads, 2, 'only the first file was read, slice by slice');
  assert.equal((await context.__SILO_NATIVE_SAVE__.save(context.URL.createObjectURL(new Blob(['x'])), 'c.json')).status, 'saved', 'free again afterwards');
});

test('a save that ended while no page was open is announced once to the next page', async () => {
  const android = port((m, self) => { if (m.method === 'save-hello') self.reply({ method: 'save-result', id: 'old-op', status: 'failed', reason: 'interrupted' }); });
  const { page } = shell({ android }), seen = events(page);
  page.dispatchEvent(new Event('DOMContentLoaded')); await tick(1);
  assert.deepEqual(seen.map(e => [e.id, e.status, e.reason, e.recovered]), [['old-op', 'failed', 'interrupted', true]]);
});

test('memory: a 130 MiB file is sent without a second whole copy in the page', { timeout: 300000 }, async () => {
  // Measured in a child process of its own with a forced GC before the baseline, so other tests' garbage does not count.
  if (!process.env.SILO_SHELL_MEMORY_CHILD) {
    const run = spawnSync(process.execPath, ['--expose-gc', '--test', '--test-name-pattern=memory: a 130', fileURLToPath(import.meta.url)], { env: { ...process.env, SILO_SHELL_MEMORY_CHILD: '1' }, encoding: 'utf8', maxBuffer: 1 << 22 });
    const line = (run.stdout.match(/# 130 MiB save:[^\n]*/) || [''])[0]; if (line) console.log(line.slice(2));
    assert.equal(run.status, 0, run.stdout.slice(-2000) + run.stderr.slice(-2000)); return;
  }
  let total = 0, peak = 0;
  const android = port((m, self) => { if (m.method === 'save-begin') self.reply({ method: 'save-ack', id: m.id, index: -1 }); if (m.method === 'save-chunk') { total += m.data.length; self.reply({ method: 'save-ack', id: m.id, index: m.index }); } if (m.method === 'save-end') self.reply({ method: 'save-result', id: m.id, status: 'saved', reason: 'saved' }); });
  const { context } = shell({ android }), size = 130 * 1024 * 1024, blob = new Blob([new Uint8Array(size).fill(7)]);
  global.gc(); const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; }, base = used();
  const sample = setInterval(() => { peak = Math.max(peak, used() - base); }, 1);
  const result = await context.__SILO_NATIVE_SAVE__.save(context.URL.createObjectURL(blob), 'big.json');
  clearInterval(sample);
  assert.equal(result.status, 'saved'); assert(total > size);
  console.log(`130 MiB save: peak ${Math.round(peak / 1048576)} MiB above the page's own Blob (heap + array buffers, garbage included)`);
  // Garbage from the per-chunk base64 strings is included; a whole-file ArrayBuffer (the previous version) alone would add 130 MiB.
  assert(peak < size * 0.8, `peak ${Math.round(peak / 1048576)} MiB`);
});
