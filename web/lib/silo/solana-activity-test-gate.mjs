// TEST BUILDS ONLY (owner decision, 22 Dec 2026): Solana history on devnet for the phone and simulator TEST apps, served by
// the developer's local test server. This is a second, separate path. It does not replace, wrap or relax the reviewed path
// (app/api/silo/solana/activity/route.ts with assertSiloRecoveryRuntime: https origin, release evidence, reviewed runtime,
// dedicated provider). Nothing here can make that path answer.
//
// The test path answers only when ALL of this holds, and is off in every other case:
//   - SILO_TEST_ACTIVITY_ENABLED is exactly 'true' (unset everywhere but a local .dev.vars);
//   - the runtime is a test runtime: SILO_NETWORK 'test' and SILO_SOLANA_NETWORK 'devnet';
//   - nothing of a released or mainnet runtime is present: no mainnet RPC, no release evidence, no reviewed activity
//     switch, no wallet-only Worker, no configured public origin;
//   - the request asks for devnet;
//   - the server is reached on this machine or on the local network (localhost, loopback, a .local name).
// A deployed Worker fails several of these at once (its host is public, production sets SILO_NETWORK 'mainnet',
// SILO_WORKER_ONLY, SILO_ORIGIN and the release evidence).
export const SILO_TEST_ACTIVITY_PATH='/api/silo/solana/activity-test';
// The paging cursor of the shared reader is bound to an https origin (solana-activity-policy.mjs, unchanged). A local test
// server has none, so the test path binds its cursors to this fixed name instead. It can never resolve and is never a real
// origin, and the cursors are sealed with the test path's own key, so they open nowhere else.
export const SILO_TEST_ACTIVITY_CURSOR_ORIGIN='https://silo-test-activity.invalid';
const LOCAL_HOST=/^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.local)$/i;
const set=value=>typeof value==='string'&&value.length>0;
/** Whether this environment is a test runtime that switched the test path on. Pure; reads nothing but `env`. */
export function siloTestActivityConfigured(env={}){
 return env.SILO_TEST_ACTIVITY_ENABLED==='true'&&env.SILO_ENABLED==='true'&&env.SILO_NETWORK==='test'&&env.SILO_SOLANA_NETWORK==='devnet'
  &&!set(env.SILO_SOLANA_MAINNET_RPC_URL)&&!set(env.SILO_RELEASE_EVIDENCE)&&!set(env.SILO_TRIAL_RELEASE_EVIDENCE)
  &&env.SILO_ACTIVITY_ENABLED!=='true'&&env.SILO_ACTIVITY_POLICY_ACCEPTED!=='true'&&env.SILO_WORKER_ONLY!=='true'&&!set(env.SILO_ORIGIN);
}
/** Throws unless the test path may answer this request. `origin` is the request URL's own origin. */
export function assertSiloTestActivity(env,network,origin){
 if(!siloTestActivityConfigured(env))throw Error('Test activity is not enabled in this runtime.');
 if(network!=='devnet')throw Error('Test activity reads devnet only.');
 let url;try{url=new URL(origin);}catch{throw Error('Test activity origin is invalid.');}
 if(!['http:','https:'].includes(url.protocol)||!LOCAL_HOST.test(url.hostname))throw Error('Test activity answers only on a local test server.');
 return true;
}
/** The cursor key of the test path: derived from the local session secret, never equal to it and never a provider key. */
export async function siloTestActivityCursorSecret(env={}){
 const base=env.RPC_SESSION_SECRET;if(typeof base!=='string'||base.length<16)throw Error('Test activity needs the local session secret.');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('silo-test-activity-cursor-v1:'+base));
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
