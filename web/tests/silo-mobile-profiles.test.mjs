// Mobile build profiles (apps/silo-android/web/profiles.mjs): a test build never carries mainnet settings, a prod build never
// carries test ones, the beta policy object is required, and the shell policy never lets code or styles load from /api/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertSiloMobileProfile,siloShellPolicy,withSiloAppOverrides,SILO_IOS_ORIGIN} from '../apps/silo-android/web/profiles.mjs';
const load=f=>JSON.parse(readFileSync(new URL(`../apps/silo-android/web/${f}`,import.meta.url),'utf8'));
const prod=load('config.json'),testCfg=load('config.test.json');

test('each committed configuration passes only its own profile',()=>{
 assert.equal(assertSiloMobileProfile('prod',prod).name,'prod');
 assert.equal(assertSiloMobileProfile('test',testCfg).name,'test');
 assert.throws(()=>assertSiloMobileProfile('test',prod),/mode is not test/);
 assert.throws(()=>assertSiloMobileProfile('prod',testCfg),/not the mainnet one/);
 assert.throws(()=>assertSiloMobileProfile('staging',testCfg),/Unknown profile/);
});

test('the app offers no conversion through an outside exchange, and a prod build refuses one',()=>{
 assert.equal(prod.props.configuration.crosschain.executionEnabled,false);
 const enabled=structuredClone(prod);enabled.props.configuration.crosschain.executionEnabled=true;
 assert.throws(()=>assertSiloMobileProfile('prod',enabled),/outside exchange/);
 const withTest=structuredClone(prod);withTest.props.configuration.usdcTest={enabled:true};
 assert.throws(()=>assertSiloMobileProfile('prod',withTest),/USDC test swap/);
 assert.equal('usdcTest' in withSiloAppOverrides(withTest.props).configuration,false);
 const applied=withSiloAppOverrides(enabled.props);
 assert.equal(applied.configuration.crosschain.executionEnabled,false);
 assert.equal(applied.configuration.atomic.executionEnabled,enabled.props.configuration.atomic.executionEnabled);
 assert.equal(enabled.props.configuration.crosschain.executionEnabled,true);
});

test('a missing or malformed beta policy stops both profiles',()=>{
 for(const [name,cfg] of [['prod',prod],['test',testCfg]])for(const mutate of [c=>{delete c.props.configuration.beta;},c=>{c.props.configuration.beta=null;},
  c=>{c.props.configuration.beta.paused='false';},c=>{delete c.props.configuration.beta.caps.xmrAtomic;},c=>{c.props.configuration.beta.caps.sol='-1';},c=>{delete c.props;}]){
  const copy=structuredClone(cfg);mutate(copy);
  assert.throws(()=>assertSiloMobileProfile(name,copy),/beta policy|props\.configuration/);
 }
});

test('a test build refuses every mainnet or untested surface when enabled',()=>{
 const cases=[c=>{c.props.configuration.solana.network='mainnet-beta';},c=>{c.props.configuration.xmrNode='https://xmr-node.grainpad.fun';},
  c=>{c.props.configuration.reviewedOrigin='https://silo.trading';},c=>{c.props.configuration.atomic.executionEnabled=true;},
  c=>{c.props.configuration.atomic.solXmrEnabled=true;},c=>{c.props.configuration.usdcTest.enabled=true;},c=>{c.props.configuration.swap.quotesEnabled=true;},
  c=>{c.props.configuration.crosschain.executionEnabled=true;},c=>{c.props.configuration.getXmr.enabled=true;},c=>{c.props.evmChains[0].configured=true;},
  c=>{c.props.evmChains[2].send=true;},c=>{delete c.props.evmChains;},c=>{c.props.configuration.btc={enabled:true,network:'mainnet'};}];
 for(const mutate of cases){const copy=structuredClone(testCfg);mutate(copy);assert.throws(()=>assertSiloMobileProfile('test',copy),/refused/);}
 // An inactive no-bridge swap may keep its mainnet default label; an active one on devnet is allowed.
 const devnet=structuredClone(testCfg);devnet.props.configuration.atomic={...devnet.props.configuration.atomic,executionEnabled:true,network:'devnet'};
 assert.equal(assertSiloMobileProfile('test',devnet).name,'test');
});

test('shell policy: scripts, workers and stylesheets only from bundled paths, on every platform origin',()=>{
 for(const [name,cfg] of [['prod',prod],['test',testCfg]]){
  const p=siloShellPolicy(name,cfg);
  for(const [origin,csp] of [[p.walletOrigin,p.csp],[p.walletOrigin,p.cspOwnNode],[SILO_IOS_ORIGIN,p.ios.csp],[SILO_IOS_ORIGIN,p.ios.cspOwnNode]]){
   const dir=n=>csp.split('; ').find(d=>d.startsWith(n+' '))?.split(' ').slice(1)??[];
   for(const d of ['script-src','worker-src','style-src']){
    const sources=dir(d);assert.ok(sources.length,`${d} present`);
    assert.ok(!sources.includes("'self'")&&!sources.includes('*')&&!sources.some(s=>/^https?:$/.test(s)),`${d} is not origin-wide: ${sources}`);
    for(const s of sources.filter(s=>s.includes('://')))assert.ok(s.startsWith(origin+'/')&&!s.includes('/api'),`${d} source ${s} is a bundled path of ${origin}`);
   }
   assert.ok(!csp.includes("'unsafe-eval'"),'no eval');
  }
  assert.equal(p.apiPrefix,'/api/');
  assert.ok(!p.bundledPrefixes.some(x=>x.startsWith('/api')));
 }
 assert.equal(SILO_IOS_ORIGIN,'silo-app://app','owner-approved staging origin (SILO_OWNER_DECISIONS Q6)');
});

test('the Monero SDK loader admits the iOS origin only in a mobile test bundle',async()=>{
 const {siloLocalTestOrigin}=await import('../lib/silo/browser-sdk.mjs');
 // What WebKit reports for the page (checked on the simulator): protocol and host; origin may be "null" and is not used.
 const at=u=>{const x=new URL(u);return {hostname:x.hostname,protocol:x.protocol,host:x.host,origin:x.origin};};
 assert.equal(siloLocalTestOrigin(at('http://localhost:5173/app')),true);
 // Without the test-profile constant (every web and prod build) the app origin and any web origin are refused.
 assert.equal(siloLocalTestOrigin(at('silo-app://app/app')),false);
 assert.equal(siloLocalTestOrigin(at('https://silo.trading/app')),false);
 globalThis.__SILO_MOBILE_TEST_ORIGIN__=SILO_IOS_ORIGIN;
 try{
  assert.equal(siloLocalTestOrigin(at('silo-app://app/app')),true);
  assert.equal(siloLocalTestOrigin(at('silo-app://other/app')),false);
  assert.equal(siloLocalTestOrigin(at('https://silo.trading/app')),false);
  assert.equal(siloLocalTestOrigin({hostname:'',protocol:'silo-app:',host:'',origin:'null'}),false);
  assert.equal(siloLocalTestOrigin({hostname:'app',protocol:'silo-app:',host:'app:1',origin:'null'}),false);
 }finally{delete globalThis.__SILO_MOBILE_TEST_ORIGIN__;}
});
