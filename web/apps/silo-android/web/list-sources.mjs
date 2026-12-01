// Lists every repository file that ends up in the Android wallet bundle, and compares the list with the files already
// published in graindotfun/silo-wallet (opensource/silo-wallet-published-sources.json). Read-only: it writes nothing and
// publishes nothing. It is the input for the public export plan (docs/silo-android/PUBLIC_EXPORT_PLAN.md).
// Usage: node apps/silo-android/web/list-sources.mjs [--all]
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,relative,sep} from 'node:path';
import {bundleAliases,COPIED_DIRS,COPIED_FILES} from './bundle-config.mjs';
const here=fileURLToPath(new URL('.',import.meta.url)),repo=join(here,'../../..'),at=p=>join(repo,p);
const rel=p=>relative(repo,p).split(sep).join('/');
const ids=new Set();
await build({configFile:false,root:here,publicDir:false,logLevel:'silent',define:{__GRAINPAD_COMMIT__:'"x"','process.env.NODE_ENV':'"production"'},
 plugins:[react(),{name:'collect',generateBundle(_,bundle){for(const c of Object.values(bundle))if(c.modules)for(const id of Object.keys(c.modules))ids.add(id.split('?')[0]);}}],
 resolve:{alias:bundleAliases(repo)},build:{write:false,minify:false,target:'es2022'}});
const inRepo=[...ids].filter(i=>!i.startsWith('\0')&&!i.includes('node_modules')).map(rel).filter(p=>!p.startsWith('..')).sort();
const packages=new Set([...ids].filter(i=>i.includes('node_modules')).map(i=>{const parts=i.split(/node_modules[\\/]/).pop().split(/[\\/]/);return parts[0].startsWith('@')?parts.slice(0,2).join('/'):parts[0];}));
const walk=d=>readdirSync(d).sort().flatMap(n=>{const p=join(d,n);return statSync(p).isDirectory()?walk(p):[rel(p)];});
const copied=COPIED_DIRS.flatMap(d=>walk(at('public/'+d))).concat(COPIED_FILES.map(f=>'public/'+f));
const pub=JSON.parse(readFileSync(at('opensource/silo-wallet-published-sources.json'),'utf8'));
const bySource=new Map(pub.files.map(f=>[f.source,f]));
console.log(`Public list: silo-wallet at ${pub.publicCommit} (private source ${pub.sourceCommit.slice(0,9)}). Refresh that file before relying on these numbers.`);
for(const [name,list] of [['Bundled source modules',inRepo],['Static files copied from public/',copied]]){
 const missing=list.filter(f=>!bySource.has(f)),modified=list.filter(f=>bySource.get(f)?.status==='modified');
 console.log(`${name}: ${list.length}. Already public and unchanged: ${list.length-missing.length-modified.length}. Public but edited for the public repository: ${modified.length}. Not in the public list: ${missing.length}.`);
 if(process.argv.includes('--all')){for(const f of modified)console.log('  edited  ',f);for(const f of missing)console.log('  missing ',f);}
}
console.log(`npm packages in the bundle: ${packages.size}${process.argv.includes('--all')?'\n  '+[...packages].sort().join('\n  '):''}`);
