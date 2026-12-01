// Native-shell scripts outside the web bundle (assets/*.js such as shell.js and silo-clipboard.js) are executable code injected
// at document start, so a release check must cover each one: same bytes as the checkout, none missing, none extra.
// Pure function, so the rule is tested without an APK (tests/silo-android-native-assets.test.mjs).
import {createHash} from 'node:crypto';
/** The ART baseline profile the Android Gradle plugin writes into release builds: compiler hints, not code the WebView runs, and
 * generated, so not in the checkout. Only these two exact names are excluded from the byte comparison; anything else under
 * assets/dexopt/ (or anywhere else outside www/) must match the checkout like any native script. */
export const GENERATED_ART_PROFILES=Object.freeze(['assets/dexopt/baseline.prof','assets/dexopt/baseline.profm']);
const sha=b=>createHash('sha256').update(b).digest('hex');
/** apkNames: entry names under assets/ (prefix already removed), excluding assets/www/. local: Map name -> bytes from the checkout.
 *  readApk(name) -> bytes. Returns a list of problems; empty means every native asset matches both ways. */
export function nativeAssetProblems(apkNames,local,readApk){
 const problems=[],seen=new Set();
 for(const name of apkNames){if(GENERATED_ART_PROFILES.includes(name))continue;seen.add(name);const want=local.get(name);
  if(!want){problems.push(`Extra native asset in package: ${name}`);continue;}
  if(sha(readApk(name))!==sha(want))problems.push(`Different bytes: ${name}`);}
 for(const name of local.keys())if(!seen.has(name))problems.push(`Missing from package: ${name}`);
 return problems;
}
