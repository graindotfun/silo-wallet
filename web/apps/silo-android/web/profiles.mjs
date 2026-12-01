// Build profiles of the Silo mobile apps (Android and iOS share one web bundle). Two profiles only:
//   prod  the live wallet configuration captured from https://silo.trading (config.json), mainnet, real funds.
//   test  Solana devnet + Monero stagenet only (config.test.json), API on a local test server. Never mainnet.
// A profile whose configuration does not match it is refused before anything is built, so a test build can never carry a
// mainnet configuration and a release build can never carry a test one. The beta policy object (pause, caps) is required in
// both: the wallet treats a missing policy as "no beta gate" (siloBetaFreshness(null) is null), so its absence must stop the
// build, not silently pass.
export const SILO_STAGENET_NODES=Object.freeze(['https://stagenet.xmr.kernal.eu:38089']);
export const SILO_MAINNET_NODE='https://xmr-node.grainpad.fun';
// The iOS origin the owner approved for staging on the signed path (docs/product/SILO_OWNER_DECISIONS.md, Q6, 18 Oct).
export const SILO_IOS_ORIGIN='silo-app://app';
export const SILO_MOBILE_PROFILES=Object.freeze({
 prod:Object.freeze({name:'prod',configFile:'config.json',apiOrigin:'https://silo.trading',walletOrigin:'https://silo.trading'}),
 // The emulator reaches the Mac's test server through `adb reverse tcp:5173 tcp:5173`; the iOS Simulator shares the Mac's
 // loopback. http://localhost is a secure context, so the wallet's WebCrypto and WASM run as they do on https.
 test:Object.freeze({name:'test',configFile:'config.test.json',apiOrigin:'http://localhost:5173',walletOrigin:'http://localhost:5173'}),
});
// Owner decision, 1 Dec 2026: the first store release offers no conversion through an outside custodial exchange. The web
// wallet is unchanged. The devnet/stagenet USDC test swap is left out too: the app is real funds only and its network
// policy does not allow the test endpoints.  capture-config.mjs and preflight-funded-test.mjs apply this to the captured live configuration.
export function withSiloAppOverrides(props){
 const {usdcTest:_testOnly,...c}=props.configuration;
 return {...props,configuration:{...c,crosschain:{...c.crosschain,executionEnabled:false,executionReasons:['Conversion through an outside exchange is not offered in the app.']}}};
}
const capsOk=caps=>caps&&['sol','xmr','solLamports','xmrAtomic'].every(k=>typeof caps[k]==='string'&&/^\d+(\.\d+)?$/.test(caps[k]));
/** Throws unless `config` (the parsed config file: {props:{configuration,...}}) belongs to `profile`. Returns the profile. */
export function assertSiloMobileProfile(profileName,config){
 const profile=SILO_MOBILE_PROFILES[profileName];
 if(!profile)throw Error(`Unknown profile ${JSON.stringify(profileName)}: use prod or test.`);
 const c=config?.props?.configuration;
 if(!c||typeof c!=='object')throw Error('The configuration file has no props.configuration.');
 const beta=c.beta;
 if(!beta||typeof beta!=='object'||typeof beta.paused!=='boolean'||typeof beta.closed!=='boolean'||!capsOk(beta.caps))
  throw Error('The configuration has no complete beta policy (paused, closed, caps): refused, the app would run without a pause or caps.');
 if(profile.name==='test'){
  if(c.mode!=='test')throw Error('Test profile refused: configuration mode is not test.');
  if(c.solana?.network!=='devnet')throw Error('Test profile refused: Solana network is not devnet.');
  if(c.xmrNode&&!SILO_STAGENET_NODES.includes(c.xmrNode))throw Error('Test profile refused: Monero node is not a known stagenet node.');
  if(c.btc?.enabled&&c.btc?.network==='mainnet')throw Error('Test profile refused: Bitcoin mainnet.');
  if(c.reviewedOrigin)throw Error('Test profile refused: a reviewed (mainnet) origin is set.');
  // Features whose program, provider or endpoints do not follow solana.network: refused when enabled in a test build unless
  // they are explicitly on test networks. atomic.network may read mainnet while the swap is off (its default), never when on.
  const a=c.atomic||{};
  if((a.executionEnabled||a.solXmrEnabled)&&a.network!=='devnet')throw Error('Test profile refused: the no-bridge swap is enabled off devnet.');
  if(c.usdcTest?.enabled||c.usdcTest?.acceptsNew)throw Error('Test profile refused: the USDC test swap is enabled without a reviewed test endpoint.');
  for(const [k,on] of [['swap',c.swap?.executionEnabled||c.swap?.quotesEnabled],['crosschain',c.crosschain?.executionEnabled],['getXmr',c.getXmr?.enabled]])
   if(on)throw Error(`Test profile refused: ${k} is a mainnet-only feature and is enabled.`);
  const evm=config.props.evmChains;
  if(!Array.isArray(evm))throw Error('Test profile refused: evmChains missing.');
  if(evm.some(e=>e?.configured||e?.send))throw Error('Test profile refused: an EVM chain is configured for reads or sends.');
 }else{
  if(c.mode!=='mainnet'||c.solana?.network!=='mainnet-beta')throw Error('Prod profile refused: configuration is not the mainnet one.');
  if(c.crosschain?.executionEnabled)throw Error('Prod profile refused: conversion through an outside exchange is not offered in the app.');
  if(c.usdcTest?.enabled)throw Error('Prod profile refused: the USDC test swap is not part of the app.');
  if(c.reviewedOrigin&&c.reviewedOrigin!==profile.walletOrigin)throw Error('Prod profile refused: reviewed origin differs from the wallet origin.');
 }
 return profile;
}
/** The network policy both native shells enforce, derived from the profile and its configuration only. Written into the bundle
 * as SHELL_POLICY.json (covered by APP_ASSET_MANIFEST.json), read by the Kotlin and Swift shells.
 * Scripts and workers are allowed only from the bundled paths, never from 'self' as a whole: a script or worker requested from
 * /api/ (the one path that reaches the network) is blocked by the policy before any request is made. The bundled paths are
 * answered locally with 200 or 404 and never redirect, so the looser path matching CSP applies after a redirect never comes
 * into play. */
export function siloShellPolicy(profileName,config){
 const profile=assertSiloMobileProfile(profileName,config),c=config.props.configuration;
 const node=c.xmrNode?new URL(c.xmrNode).origin:(profile.name==='prod'?SILO_MAINNET_NODE:SILO_STAGENET_NODES[0]);
 const connect=[`'self'`,node,...(profile.name==='prod'?['https://solana-rpc.publicnode.com']:['https://api.devnet.solana.com'])];
 // Code (scripts, workers) and stylesheets only from bundled paths of the page's own origin `o`; inline style attributes stay
 // allowed because the wallet's components set them. Nothing under /api/ is eligible for any of the three.
 const csp=(o,own)=>["default-src 'none'","base-uri 'none'","object-src 'none'","frame-src 'none'","frame-ancestors 'none'","form-action 'none'",
  `script-src ${o}/assets/ ${o}/silo-sdk/ ${o}/theme-init.js 'wasm-unsafe-eval' blob:`,`style-src ${o}/assets/ 'unsafe-inline'`,"img-src 'self' data:","font-src 'self'",
  `connect-src ${connect.join(' ')}${own?' https:':''}`,`worker-src ${o}/assets/ ${o}/silo-sdk/ blob:`].join('; ');
 const o=profile.walletOrigin;
 return {format:1,profile:profile.name,walletOrigin:o,apiOrigin:profile.apiOrigin,
  bundledPrefixes:['/assets/','/silo-sdk/','/silo-icons/','/fonts/','/brand/'],bundledFiles:['/theme-init.js','/APP_ASSET_MANIFEST.json','/SHELL_POLICY.json'],
  documents:['/app','/app/','/app/node'],apiPrefix:'/api/',csp:csp(o,false),cspOwnNode:csp(o,true),
  // iOS cannot serve https://silo.trading from the bundle (WKWebView never hands https loads to the app), so the iOS shell runs
  // the same bundle at its own scheme and forwards /api/ to apiOrigin natively, JSON only (apps/silo-ios).
  ios:{walletOrigin:SILO_IOS_ORIGIN,csp:csp(SILO_IOS_ORIGIN,false),cspOwnNode:csp(SILO_IOS_ORIGIN,true)}};
}
