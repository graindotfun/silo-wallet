// Builds the static wallet bundle shared by the Android and iOS apps from the checked-out commit.
// Usage: node build.mjs [--profile prod|test] [--out DIR]   (default: prod, ../android/app/src/main/assets/www)
// Writes APP_ASSET_MANIFEST.json (format 1: sourceCommit, configSha256, sha256 of every file) so anyone can recompute it from
// the public source, and SHELL_POLICY.json (the network policy the native shells enforce, profiles.mjs). The profile's
// configuration is checked before the build: a test build with a mainnet configuration, or the reverse, is refused.
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {cp,mkdir,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,relative,sep} from 'node:path';
import {bundleAliases,COPIED_DIRS,COPIED_FILES} from './bundle-config.mjs';
import {assertSiloMobileProfile,siloShellPolicy,SILO_IOS_ORIGIN} from './profiles.mjs';
const arg=n=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:undefined;};
const here=fileURLToPath(new URL('.',import.meta.url)),repo=join(here,'../../..'),out=arg('--out')||join(here,'../android/app/src/main/assets/www');
const profileName=arg('--profile')||'prod';
const configPath=join(here,profileName==='test'?'config.test.json':'config.json');
const cfg=await readFile(configPath,'utf8');
const config=JSON.parse(cfg);assertSiloMobileProfile(profileName,config);const policy=siloShellPolicy(profileName,config);
const commit=execFileSync('git',['-C',repo,'rev-parse','HEAD']).toString().trim();
// The manifest names one commit: the tree must be clean and on that commit both before and after the build, so a concurrent
// edit or checkout cannot produce a bundle whose manifest describes source it was not built from.
const dirty=()=>execFileSync('git',['-C',repo,'status','--porcelain']).toString().trim();
if(dirty())throw Error('Uncommitted changes: commit first, so the manifest commit describes this build.');
const at=p=>join(repo,p);
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
await build({configFile:false,root:here,publicDir:false,define:{__GRAINPAD_COMMIT__:JSON.stringify(commit),
  // Test profile only: the iOS app's own origin may load the Monero SDK in a held (test) build, like localhost on the web.
  ...(profileName==='test'?{__SILO_MOBILE_TEST_ORIGIN__:JSON.stringify(SILO_IOS_ORIGIN)}:{}),'process.env.NODE_ENV':'"production"'},
 plugins:[react()],
 resolve:{alias:bundleAliases(repo,configPath,profileName)},
 build:{outDir:out,emptyOutDir:true,minify:true,sourcemap:false,target:'es2022',chunkSizeWarningLimit:4000}});
for(const d of COPIED_DIRS)await cp(at(`public/${d}`),join(out,d),{recursive:true});
for(const f of COPIED_FILES)await cp(at(`public/${f}`),join(out,f));
await writeFile(join(out,'SHELL_POLICY.json'),JSON.stringify(policy,null,1)+'\n');
const files=[];
async function walk(dir){for(const e of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){const p=join(dir,e.name);if(e.isDirectory())await walk(p);else{const b=await readFile(p);files.push({path:relative(out,p).split(sep).join('/'),bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')});}}}
await walk(out);
// The compiled code must match its profile (checked on the built files, not on the configuration): only a test bundle carries
// the test-network signer and the iOS test origin for the Monero SDK loader; a prod bundle carries the held stand-in only.
{const js=(await Promise.all(files.filter(f=>f.path.startsWith('assets/')&&f.path.endsWith('.js')).map(f=>readFile(join(out,f.path),'utf8')))).join('\n');
 const held=js.includes('Test-network signing is not part of this build.'),iosTest=!js.includes('__SILO_MOBILE_TEST_ORIGIN__');// replaced by its value only in a test build
 if(profileName==='test'&&(held||!iosTest))throw Error('Test bundle is missing the test-network signer or the iOS test origin.');
 if(profileName==='prod'&&(!held||iosTest))throw Error('Prod bundle carries test-network code.');}
if(dirty()||execFileSync('git',['-C',repo,'rev-parse','HEAD']).toString().trim()!==commit)throw Error('Source changed during the build: bundle refused.');
await writeFile(join(out,'APP_ASSET_MANIFEST.json'),JSON.stringify({format:1,sourceCommit:commit,configSha256:createHash('sha256').update(cfg).digest('hex'),files},null,1)+'\n');
console.log(`Built ${files.length} files at ${commit.slice(0,9)}, profile ${profileName}, into ${out}`);
