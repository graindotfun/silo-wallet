import type { NativeChain, NativeKeyringStore, NativeNetwork } from './native-keyring.mjs';
export function openNativeKeyringStore(chain:NativeChain, options?:{factory?:IDBFactory;locks?:LockManager;network?:NativeNetwork;wrap?:import("./native-vault-wrap.mjs").NativeVaultWrap|null}):Promise<NativeKeyringStore>;
