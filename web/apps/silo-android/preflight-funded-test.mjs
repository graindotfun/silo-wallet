// Run this right before a funded test with the Android app. It moves no funds and sends nothing but one page request.
// Usage: node apps/silo-android/preflight-funded-test.mjs <apk>
// It answers two questions:
//   1. Does the wallet code inside this APK equal this checkout? (verify-apk.mjs)
//   2. Do this checkout's wallet code and frozen configuration equal what the live site is serving right now? A client and a server that
//      disagree on the swap protocol could leave XMR locked until the refund time, so a mismatch means: do not test swaps.
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {captureWalletProps,canonical} from './web/capture-lib.mjs';
import {withSiloAppOverrides} from './web/profiles.mjs';
const apk=process.argv[2];
if(!apk)throw Error('Usage: preflight-funded-test.mjs <apk>');
const here=fileURLToPath(new URL('.',import.meta.url)),repo=join(here,'../..');
const git=(...a)=>execFileSync('git',['-C',repo,...a]).toString().trim();
let ok=true;
const step=(name,pass,detail)=>{console.log(`${pass?'PASS':'STOP'}  ${name}${detail?': '+detail:''}`);if(!pass)ok=false;};
step('APK wallet code equals this checkout',spawnSync('node',[join(here,'verify-apk.mjs'),apk],{stdio:'ignore'}).status===0,'verify-apk.mjs');
const {props:livePage,html:page}=await captureWalletProps();
const props=withSiloAppOverrides(livePage);
// The APK carries a frozen copy of the page configuration (swap program id, provider, flags, node address).
const frozen=JSON.parse(readFileSync(join(here,'web/config.json'),'utf8')).props;
step('Configuration frozen in the app equals the live page (plus the app overrides)',canonical(props)===canonical(frozen),canonical(props)===canonical(frozen)?'web/config.json':'the live configuration changed: run web/capture-config.mjs, commit, rebuild the APK');
const counts=new Map();for(const m of page.matchAll(/\b[0-9a-f]{40}\b/g))counts.set(m[0],(counts.get(m[0])||0)+1);
const live=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
step('Live site names its commit',Boolean(live),live||'no 40-hex commit found in the page');
if(live){
 let known=true;try{git('cat-file','-e',live+'^{commit}');}catch{known=false;}
 step('Live commit exists in this repository',known,known?'':'run git fetch, then try again');
 if(known){
  // Everything the wallet bundle is built from, except the Android shell itself and its docs.
  const changed=git('diff','--name-only',live,'HEAD','--','components','lib','app','public','vendor','data/lab-display.json','package-lock.json').split('\n').filter(Boolean);
  step('Wallet code here equals the live commit',changed.length===0,changed.length?`${changed.length} file(s) differ, first: ${changed.slice(0,5).join(', ')}`:`live ${live.slice(0,9)}, checkout ${git('rev-parse','--short=9','HEAD')}`);
 }
}
// Limits: the live commit is read as the most frequent 40-hex id in the page, and during a gradual rollout the site can
// serve two versions; run this again right before the swap test.
console.log(ok?'\nPreflight passed. Follow docs/silo-android/FUNDED_TEST_PLAN.md. Smallest amounts only.':'\nPreflight did NOT pass. Do not run funded tests with this APK.');
process.exit(ok?0:1);
