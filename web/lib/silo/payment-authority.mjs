import {siloBetaConfiguration} from './beta-guard.mjs';
/** Who vouches for a mainnet payment in this deployment (security review of the candidate, 21 October 2026, N1).
 *
 *   'account'    — account sync is on: the unlocked, synced, trusted account vault reserves, records and admits every payment
 *                  (lib/silo/sync/signing-gate.mjs), as before.
 *   'local-beta' — the closed beta without account sync (owner decision, 21 October 2026): this device alone, with its durable
 *                  journals (the Solana transfer journal in local storage, the Monero wallet's encrypted pending record) and
 *                  its exclusive locks (the Web Lock around every Solana payment step, the Monero journal's single in-flight
 *                  operation). The server binds a review and its submission to this browser's invitation instead of an account.
 *   'held'       — anything else: no mainnet payment can be prepared, admitted or dispatched.
 *
 * The choice is explicit: SILO_PAYMENT_AUTHORITY=local-beta turns the local policy on, and only while the beta is closed and
 * no account runtime is configured. The two never combine: an account runtime with the local setting is a contradiction and
 * holds. Nothing here reads a secret. */
export const SILO_PAYMENT_AUTHORITIES=Object.freeze(['account','local-beta','held']);
export function siloPaymentAuthority(env={},{accountRuntime=false}={}){
 const setting=env.SILO_PAYMENT_AUTHORITY;
 if(accountRuntime)return setting===undefined||setting===null||setting===''||setting==='account'?'account':'held';
 if(setting!=='local-beta')return 'held';
 try{return siloBetaConfiguration(env).closed?'local-beta':'held';}catch{return 'held';}
}
