/** Paste in the Android app: assets/silo-clipboard.js in a VM, with its bootstrap substituted as SiloClipboard.register does, and
 * a fake native port that answers like the WebView (a plain {data} object, no trust flag: js_injection/renderer/js_binding.cc)
 * and admits like SiloClipboard.kt (a hello registers only with the bootstrap; capability and nonce per read), plus
 * lib/silo/paste-text.mjs.
 * Exactly one read per trusted click on a [data-silo-paste] control; refused for an unrelated tap, a synthetic click, a second
 * read, a subframe, a hidden document, an open read; page code that replaces postMessage, JSON.stringify or crypto never sees
 * the capability; a caller without the bootstrap never registers, first or not (no read at all); 5 s timeout; bounded answer; the
 * web keeps navigator.clipboard.readText. The device-side admission itself is SiloClipboardTest.kt. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { siloPasteText } from '../lib/silo/paste-text.mjs';

const BOOT = '9'.repeat(64);   // a test value; the app mints a fresh one per run
const template = readFileSync(new URL('../apps/silo-android/android/app/src/main/assets/silo-clipboard.js', import.meta.url), 'utf8');
const source = template.replace("'__SILO_PASTE_BOOTSTRAP__'", `'${BOOT}'`);
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const SAMPLE = 'sample-text-not-from-any-clipboard';
const HELLO = /^\{"op":"hello","boot":"([0-9a-f]{64})","cap":"([0-9a-f]{64})","nonce":"([0-9a-f]{32})"\}$/, READ = /^\{"op":"read","id":"(p[1-9][0-9]{0,8})","cap":"([0-9a-f]{64})","nonce":"([0-9a-f]{32})"\}$/;

/** One document's native port: WebView-shaped replies ({data} only) and SiloClipboard.kt's admission for that document.
 * `drop` loses messages before they reach the device (the shell's hello never arriving). */
function nativePort({ answer = () => ({ ok: true, text: SAMPLE }), drop = () => false } = {}) {
  const listeners = [], port = { sent: [], reads: 0, hold: false, held: [], cap: null };
  port.deliver = data => listeners.forEach(fn => fn({ data }));
  port.addEventListener = (type, fn) => { if (type === 'message') listeners.push(fn); };
  port.postMessage = text => {
    port.sent.push(text);
    if (drop(text)) return;
    let reply;
    const hello = HELLO.exec(text), read = READ.exec(text);
    if (hello) { const [, boot, cap, nonce] = hello; if (boot === BOOT) { port.cap = cap; reply = { op: 'hello', ok: true, nonce }; } else reply = { op: 'hello', ok: false, nonce }; }
    else if (read) {
      const [, id, cap, nonce] = read;
      if (port.cap === null || cap !== port.cap) reply = { id, nonce, ok: false, error: 'capability' };
      else { port.reads++; reply = { id, nonce, ...answer() }; }
    } else return;   // not the exact schema: no answer
    const data = JSON.stringify(reply);
    if (port.hold && read) port.held.push(data); else queueMicrotask(() => port.deliver(data));
  };
  port.flush = () => { port.hold = false; port.held.splice(0).forEach(port.deliver); };
  return port;
}

const pasteButton = { closest: selector => selector === '[data-silo-paste]' ? pasteButton : null };
const otherButton = { closest: () => null };

function shell(port, { visible = true, subframe = false, script = source } = {}) {
  const registry = [], long = [], document = { visibilityState: visible ? 'visible' : 'hidden', addEventListener() {} };
  const addEventListener = (type, fn, capture) => registry.push({ type, fn, capture: capture === true });
  // Per-document copies of what page code could replace (JSON, crypto), so a test can tamper with them.
  const context = vm.createContext({ console, Blob, Event, CustomEvent, btoa, atob, JSON: { parse: JSON.parse, stringify: JSON.stringify }, Error, Map, Promise, Object, Uint8Array, ArrayBuffer, DataView, String, Date, Array, Math, Boolean,
    crypto: { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto), subtle: globalThis.crypto.subtle },
    setTimeout: (fn, ms) => { if (ms === 5000) { const t = { fn, cleared: false }; long.push(t); return t; } return setTimeout(fn, ms); },
    clearTimeout: t => { if (t && typeof t === 'object' && 'cleared' in t) t.cleared = true; else clearTimeout(t); },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, HTMLAnchorElement: class {}, navigator: {}, document,
    SiloAndroid: { postMessage() {}, addEventListener() {} }, addEventListener, dispatchEvent() {} });
  context.globalThis = context; context.top = subframe ? {} : context;
  if (port) Object.defineProperty(context, 'SiloClipboardNative', { value: port, writable: false, configurable: false, enumerable: true });
  vm.runInContext(script, context);
  const run = (type, event, phase) => registry.filter(l => l.type === type && l.capture === phase).forEach(l => l.fn(event));
  /** A click as the browser dispatches it: capture listeners, then the page's handler (React, at the root), then bubble listeners. */
  const click = (target, handler, { trusted = true, stopped = false } = {}) => { const event = { type: 'click', isTrusted: trusted, target }; run('click', event, true); const result = handler?.(); if (!stopped) run('click', event, false); return result; };
  const pagehide = () => run('pagehide', { type: 'pagehide' }, false);
  return { context, document, paste: context.__SILO_NATIVE_PASTE__, click, pagehide, fireTimeouts: () => long.splice(0).forEach(t => { if (!t.cleared) t.fn(); }) };
}
const settle = () => tick(2);
const reads = port => port.sent.filter(text => READ.test(text));

test('WebView-shaped replies (plain {data}, no trust flag): the registration completes and a Paste click reads', async () => {
  const port = nativePort(), { context, paste, click } = shell(port);
  assert.equal(port.sent.length, 1); assert.match(port.sent[0], HELLO); assert.equal(HELLO.exec(port.sent[0])[1], BOOT);
  assert.equal(Object.keys(context).some(key => String(context[key]).includes(BOOT)), false, 'the bootstrap is in no global');
  assert.equal(String(context.__SILO_NATIVE_PASTE__.read).includes(BOOT), false, 'nor in the source of the exposed function');
  await settle();
  assert.equal(await click(pasteButton, () => paste.read()), SAMPLE);
  const [, id, cap, nonce] = READ.exec(port.sent[1]);
  assert.equal(id, 'p1'); assert.equal(cap, port.cap); assert.match(nonce, /^[0-9a-f]{32}$/);
  assert.ok(Object.isFrozen(paste));
  assert.throws(() => { context.__SILO_NATIVE_PASTE__ = { version: 1, read: async () => 'evil' }; }, TypeError);
});

test('one read per trusted Paste click: a second read in the same click, and a read after it, are refused', async () => {
  const port = nativePort(), { paste, click } = shell(port); await settle();
  const [first, second] = click(pasteButton, () => [paste.read(), paste.read()]);
  assert.equal(await first, SAMPLE);
  await assert.rejects(second, error => error.siloPaste === 'gesture');
  await assert.rejects(paste.read(), error => error.siloPaste === 'gesture', 'no read outside a click');
  assert.equal(reads(port).length, 1);
});

test('an unrelated tap and a synthetic click on the Paste control never read; nothing is sent', async () => {
  const port = nativePort(), { paste, click } = shell(port); await settle();
  await assert.rejects(click(otherButton, () => paste.read()), error => error.siloPaste === 'gesture');
  await assert.rejects(click(pasteButton, () => paste.read(), { trusted: false }), error => error.siloPaste === 'gesture');
  click(pasteButton, () => {});
  await assert.rejects(paste.read(), error => error.siloPaste === 'gesture');
  click(pasteButton, () => {}, { stopped: true }); await tick(5);
  await assert.rejects(paste.read(), error => error.siloPaste === 'gesture');
  assert.equal(reads(port).length, 0);
});

test('page code that replaces postMessage, JSON.stringify or crypto after the shell never sees the capability', async () => {
  const port = nativePort(), { context, paste, click } = shell(port); await settle();
  const seen = [], original = port.postMessage;
  port.postMessage = text => { seen.push(['postMessage', String(text)]); return original(text); };
  context.JSON.stringify = value => { seen.push(['stringify', String(globalThis.JSON.stringify(value))]); return globalThis.JSON.stringify(value); };
  context.crypto.getRandomValues = array => { seen.push(['random', '']); return array; };
  assert.equal(await click(pasteButton, () => paste.read()), SAMPLE);
  assert.equal(seen.filter(([, text]) => text.includes(port.cap)).length, 0, 'no replaced function saw the capability');
  assert.deepEqual(seen, [], 'none of them was even called');
  assert.equal(port.reads, 1);
});

test('missing shell first: a non-removable port, the shell hello never arrives, a first non-shell claimant: zero clipboard reads', async () => {
  const port = nativePort({ drop: text => HELLO.test(text) && HELLO.exec(text)[1] === BOOT });   // the shell's hello is lost
  const { context, paste, click } = shell(port); await settle();
  assert.equal('SiloClipboardNative' in context, true, 'the WebView kept the page-global port');
  const guess = 'c'.repeat(64);
  port.postMessage(`{"op":"hello","boot":"${'0'.repeat(64)}","cap":"${guess}","nonce":"${'1'.repeat(32)}"}`);   // first claimant, no bootstrap
  port.postMessage(`{"op":"read","id":"p9","cap":"${guess}","nonce":"${'d'.repeat(32)}"}`);
  await settle();
  assert.equal(port.cap, null, 'nothing was registered');
  assert.equal(port.reads, 0, 'the clipboard was never read, and no second hello was needed for that');
  await assert.rejects(click(pasteButton, () => paste.read()), error => error.siloPaste === 'unavailable', 'the page falls back to the system paste');
});

test('no bootstrap in the script (setup incomplete): nothing is registered and Paste is unavailable', async () => {
  const port = nativePort(), { paste, click } = shell(port, { script: template }); await settle();
  assert.equal(port.sent.length, 0, 'no hello without the bootstrap');
  await assert.rejects(click(pasteButton, () => paste.read()), error => error.siloPaste === 'unavailable');
  assert.ok(!source.includes('__SILO_PASTE_BOOTSTRAP__') && template.split('__SILO_PASTE_BOOTSTRAP__').length === 2, 'exactly one placeholder, replaced');
});

test('page code registering through the raw port after the shell: refused, and it neither reads nor disturbs the shell', async () => {
  const port = nativePort(), { paste, click } = shell(port); await settle();
  const shellCap = port.cap;
  port.postMessage(`{"op":"hello","boot":"${'e'.repeat(64)}","cap":"${'e'.repeat(64)}","nonce":"${'2'.repeat(32)}"}`);
  port.postMessage(`{"op":"read","id":"p7","cap":"${'e'.repeat(64)}","nonce":"${'3'.repeat(32)}"}`);
  await settle();
  assert.equal(port.cap, shellCap); assert.equal(port.reads, 0);
  assert.equal(await click(pasteButton, () => paste.read()), SAMPLE, 'the shell answer for its own hello is the one that counts');
});

test('a read answer counts only with its own nonce', async () => {
  const port = nativePort(), { paste, click } = shell(port); await settle();
  port.hold = true;
  const open = click(pasteButton, () => paste.read());
  port.deliver(JSON.stringify({ id: 'p1', nonce: '0'.repeat(32), ok: true, text: 'forged' }));
  port.flush();
  assert.equal(await open, SAMPLE);
});

test('pagehide clears the arm and fails an open read; its late answer is ignored', async () => {
  const port = nativePort(), { paste, click, pagehide } = shell(port); await settle();
  port.hold = true;
  const open = click(pasteButton, () => paste.read());
  pagehide();
  await assert.rejects(open, error => error.siloPaste === 'navigation');
  port.flush();
  click(pasteButton, () => {}, { stopped: true }); pagehide();
  await assert.rejects(paste.read(), error => error.siloPaste === 'gesture');
});

test('refused from a subframe, in a hidden document, while a read is open, and whatever the device refuses', async () => {
  const sub = nativePort(), framed = shell(sub, { subframe: true }); await settle();
  await assert.rejects(framed.click(pasteButton, () => framed.paste.read()), error => error.siloPaste === 'frame');
  const hidden = nativePort(), back = shell(hidden, { visible: false }); await settle();
  await assert.rejects(back.click(pasteButton, () => back.paste.read()), error => error.siloPaste === 'background');
  assert.equal(reads(sub).length + reads(hidden).length, 0);
  const port = nativePort(), { paste, click } = shell(port); await settle();
  port.hold = true; const open = click(pasteButton, () => paste.read());
  await assert.rejects(click(pasteButton, () => paste.read()), error => error.siloPaste === 'busy');
  port.flush(); assert.equal(await open, SAMPLE);
  for (const reason of ['background', 'busy', 'empty', 'too-long', 'invalid']) {
    const refusing = nativePort({ answer: () => ({ ok: false, error: reason }) }), s = shell(refusing); await settle();
    await assert.rejects(s.click(pasteButton, () => s.paste.read()), error => error.siloPaste === reason, reason);
  }
});

test('length bound and type: 256 characters pass; 257, empty or non-text answers are refused', async () => {
  for (const [text, ok] of [['x'.repeat(256), true], ['x'.repeat(257), false], ['', false], [5, false]]) {
    const s = shell(nativePort({ answer: () => ({ ok: true, text }) })); await settle();
    const read = s.click(pasteButton, () => s.paste.read());
    if (ok) assert.equal((await read).length, 256); else await assert.rejects(read, error => error.siloPaste === 'failed');
  }
});

test('timeout: no answer in 5 s fails; the late answer is ignored', async () => {
  const port = nativePort(), { paste, click, fireTimeouts } = shell(port); await settle();
  port.hold = true; const open = click(pasteButton, () => paste.read());
  fireTimeouts();
  await assert.rejects(open, error => error.siloPaste === 'timeout');
  port.flush();
  assert.equal(await click(pasteButton, () => paste.read()), SAMPLE);
});

test('fail closed: no native port means Paste is unavailable', async () => {
  const none = shell(null);
  await assert.rejects(none.click(pasteButton, () => none.paste.read()), error => error.siloPaste === 'unavailable');
});

test('helper: the web keeps navigator.clipboard.readText; the app uses the native paste; neither rejects', async () => {
  let webReads = 0;
  const web = { navigator: { clipboard: { readText: async () => { webReads++; return 'web text'; } } } };
  assert.equal(await siloPasteText(web), 'web text'); assert.equal(webReads, 1);
  const app = { ...web, __SILO_NATIVE_PASTE__: { version: 1, read: async () => 'app text' } };
  assert.equal(await siloPasteText(app), 'app text'); assert.equal(webReads, 1, 'the app never calls the WebView clipboard');
  await assert.rejects(siloPasteText({ navigator: {} }), error => error.siloPaste === 'unavailable');
  const failing = { navigator: { clipboard: { readText: async () => { throw Error('denied'); } } } };
  await assert.rejects(siloPasteText(failing), /denied/, 'a web refusal reaches the caller as before');
});
