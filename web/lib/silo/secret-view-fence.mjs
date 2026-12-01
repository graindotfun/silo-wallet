/** Hides on-screen secrets (a revealed recovery phrase or private key, words typed into a recovery quiz) whenever the page
 * may be leaving the screen, and fences reveals still in flight so they cannot land afterwards (mobile review, 24 Nov 2026).
 *
 * Signals: `pagehide` and the app shells' `silo-native-hide` event always hide, whatever `visibilityState` says at that moment;
 * `visibilitychange` hides when the state is no longer `visible`. A reveal takes a ticket with `begin()` before its async work
 * and may show its result only if `stillShown(ticket)` is true afterwards: any hide in between, or a page that is not visible
 * at completion, refuses it. Nothing here reads or stores a secret. */
export const SILO_NATIVE_HIDE_EVENT='silo-native-hide';

export function createSecretViewFence(onHide){
 let generation=0;
 const hide=()=>{generation++;onHide();};
 return {
  begin:()=>generation,
  stillShown:(ticket,doc=globalThis.document)=>ticket===generation&&(!doc||doc.visibilityState==='visible'),
  hide,
  /** Installs the listeners; returns the function that removes them. */
  install(win=globalThis,doc=globalThis.document){
   const onVisibility=()=>{if(doc.visibilityState!=='visible')hide();};
   doc.addEventListener('visibilitychange',onVisibility);
   win.addEventListener('pagehide',hide);
   win.addEventListener(SILO_NATIVE_HIDE_EVENT,hide);
   return()=>{doc.removeEventListener('visibilitychange',onVisibility);win.removeEventListener('pagehide',hide);win.removeEventListener(SILO_NATIVE_HIDE_EVENT,hide);};
  },
 };
}
