// Device storage for the test swap: IndexedDB, every value sealed with AES-GCM under a key that is generated on this device as
// NON-EXTRACTABLE (the browser can use it but no script can read it out). Values never sit in plaintext storage. This protects
// against casual reads of the browser profile; a backup file the user downloads is the way to move to another device.
export const DEVICE_DB = 'grain-usdc-xmr-swap';
const DB = DEVICE_DB, STORE = 'kv', KEY_ID = '__device_key__';
const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
});
const tx = (db, mode, fn) => new Promise((resolve, reject) => {
  const t = db.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s);
  t.oncomplete = () => resolve(out?.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
});

export async function createDeviceStore() {
  const db = await open();
  let key = await tx(db, 'readonly', (s) => s.get(KEY_ID));
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await tx(db, 'readwrite', (s) => s.put(key, KEY_ID));
  }
  const enc = new TextEncoder(), dec = new TextDecoder();
  return Object.freeze({
    async get(name) {
      const sealed = await tx(db, 'readonly', (s) => s.get(`v:${name}`));
      if (!sealed) return null;
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData: enc.encode(name) }, key, sealed.data);
      return JSON.parse(dec.decode(plain));
    },
    async set(name, value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, key, enc.encode(JSON.stringify(value)));
      await tx(db, 'readwrite', (s) => s.put({ iv, data }, `v:${name}`));
    },
  });
}
