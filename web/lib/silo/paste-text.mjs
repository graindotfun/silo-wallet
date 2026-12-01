/** Text for an explicit Paste tap. Call it directly from the tap's handler (it needs the user gesture).
 *
 * In the Silo Android app the WebView has no navigator.clipboard.readText; the shell installs `__SILO_NATIVE_PASTE__`, which reads
 * one plain-text item only for a user gesture in the foreground (apps/silo-android/.../SiloClipboard.kt). Everywhere else this is
 * navigator.clipboard.readText(), unchanged. Rejects when neither can read; the caller shows its own note. Nothing is logged here. */
export function siloPasteText(runtime = globalThis) {
  const native = runtime.__SILO_NATIVE_PASTE__;
  if (native && native.version === 1 && typeof native.read === 'function') return native.read();
  const clipboard = runtime.navigator?.clipboard;
  if (!clipboard || typeof clipboard.readText !== 'function') return Promise.reject(Object.assign(Error('Paste is not available here.'), { siloPaste: 'unavailable' }));
  return clipboard.readText();
}
