// Checks that the wallet code inside an APK is exactly the bundle this source tree builds.
// Usage: node apps/silo-android/verify-apk.mjs <apk|aab>   (an App Bundle keeps the same files under base/)     (run web/build.mjs first, at the commit the APK names)
// It compares every file under assets/www in the APK, and every native shell script under assets/ (shell.js, silo-clipboard.js, ...),
// with this checkout, by sha256, both ways.
// It does NOT cover classes.dex, the manifest or resources: a modified native shell would still pass this check.
// The whole-APK check is compare-apk.mjs: two unsigned release APKs of one commit, compared byte for byte.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {nativeAssetProblems,GENERATED_ART_PROFILES} from './native-assets.mjs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const apk=process.argv[2];
if(!apk)throw Error('Usage: verify-apk.mjs <apk>');
const www=join(fileURLToPath(new URL('.',import.meta.url)),'android/app/src/main/assets/www');
const local=JSON.parse(await readFile(join(www,'APP_ASSET_MANIFEST.json'),'utf8'));
const P=apk.endsWith('.aab')?'base/':'';
const sha=b=>createHash('sha256').update(b).digest('hex');
const unzip=name=>execFileSync('unzip',['-p',apk,P+name],{maxBuffer:1<<28});
const inApk=execFileSync('unzip',['-Z1',apk],{maxBuffer:1<<26}).toString().split('\n').filter(n=>n.startsWith(P+'assets/www/')).map(n=>n.slice(P.length)).filter(n=>n&&!n.endsWith('/'));
const packed=JSON.parse(unzip('assets/www/APP_ASSET_MANIFEST.json').toString());
let bad=0;
const here=fileURLToPath(new URL('.',import.meta.url));
const head=execFileSync('git',['-C',here,'rev-parse','HEAD']).toString().trim();
if(local.sourceCommit!==head){console.error(`Local bundle was built at ${local.sourceCommit}, checkout is ${head}. Run web/build.mjs first.`);bad++;}
// Native shell scripts: every file directly under assets/ (outside www/), both ways.
const assetsDir=join(here,'android/app/src/main/assets');
const localNative=new Map();for(const e of await readdir(assetsDir,{withFileTypes:true}))if(e.isFile())localNative.set('assets/'+e.name,await readFile(join(assetsDir,e.name)));
const apkNative=execFileSync('unzip',['-Z1',apk],{maxBuffer:1<<26}).toString().split('\n').map(n=>n.slice(P.length)).filter(n=>n.startsWith('assets/')&&!n.startsWith('assets/www/')&&!n.endsWith('/'));
const dexopt=apkNative.filter(n=>GENERATED_ART_PROFILES.includes(n));
for(const p of nativeAssetProblems(apkNative,localNative,unzip)){console.error(p);bad++;}
const nativeNames=[...localNative.keys()].map(n=>n.slice(7)).join(', ');
if(packed.sourceCommit!==local.sourceCommit){console.error(`Commit differs: APK ${packed.sourceCommit}, local build ${local.sourceCommit}`);bad++;}
const expected=new Map(local.files.map(f=>[`assets/www/${f.path}`,f.sha256]));
for(const name of inApk){if(name==='assets/www/APP_ASSET_MANIFEST.json')continue;const want=expected.get(name);if(!want){console.error('Extra file in APK:',name);bad++;continue;}if(sha(unzip(name))!==want){console.error('Different bytes:',name);bad++;}expected.delete(name);}
for(const name of expected.keys()){console.error('Missing from APK:',name);bad++;}
console.log(bad?`FAILED: ${bad} difference(s).`:`WEB BUNDLE MATCHES: ${local.files.length} wallet files and the native scripts (${nativeNames}) in the APK equal this checkout (${local.sourceCommit}). Not covered by this check: ${dexopt.length?dexopt.join(', ')+' (generated ART baseline profile), ':''}the compiled Kotlin shell (classes.dex), the manifest and resources. To cover those, build the unsigned release APK yourself (build.sh release) and run compare-apk.mjs on the two files.`);
process.exit(bad?1:0);
