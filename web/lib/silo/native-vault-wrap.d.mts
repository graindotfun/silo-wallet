/** Installed by the Silo phone app shells before the page runs; absent in every web browser. */
export type SiloNativeVaultBridge = {
  readonly version: 1;
  readonly platform?: 'android' | 'ios';
  wrap(name: string, base64: string): Promise<string>;
  unwrap(name: string, base64: string): Promise<string>;
  /** Android with array buffer messages: the same operations over raw bytes ('binary'), else 'text'. */
  transport?(): 'text' | 'binary';
  wrapBytes?(name: string, bytes: Uint8Array): Promise<Uint8Array>;
  unwrapBytes?(name: string, bytes: Uint8Array): Promise<Uint8Array>;
};
export type NativeWrappedRecord = { scope: 'silo-native-wrap-v1'; name: string; generation: string; wrapped: string[] };
export type NativeVaultWrapStats = { wrapCalls: number; unwrapCalls: number; binaryCalls: number; bridgeMs: number; lastOpen: { parts: number; ms: number } | null; lastSeal: { parts: number; ms: number } | null; lastProbe: { parts: number; ms: number } | null };
export type NativeVaultWrap = {
  serial<T>(operation: () => T | Promise<T>): Promise<T>;
  stats(): NativeVaultWrapStats;
  probe(name: string, stored: unknown): Promise<boolean>;
  seal(name: string, value: unknown): Promise<NativeWrappedRecord>;
  open<T = unknown>(name: string, stored: unknown): Promise<T>;
};
export const SILO_NATIVE_WRAP_SCOPE: 'silo-native-wrap-v1';
export function isNativeWrapped(value: unknown): value is NativeWrappedRecord;
export function siloNativeVaultWrap(runtime?: { __SILO_NATIVE_VAULT__?: SiloNativeVaultBridge }): NativeVaultWrap | null;
export function createNativeVaultWrap(bridge: SiloNativeVaultBridge): NativeVaultWrap;
export function sameStoredRecord(a: unknown, b: unknown): boolean;
