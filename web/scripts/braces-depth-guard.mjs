import {readFileSync,writeFileSync,existsSync,realpathSync,lstatSync,mkdirSync,renameSync,unlinkSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function checkBracesGuard(checkout=root,{apply=false}={}){
 const vendor=resolve(checkout,'vendor/braces-depth-guard');
 const manifest=JSON.parse(readFileSync(resolve(vendor,'manifest.json'),'utf8'));
 if(manifest.package!=='braces'||manifest.version!=='3.0.3'||!Array.isArray(manifest.files)||manifest.files.length!==5||manifest.files.map(e=>e.path).sort().join('|')!==['assert-safe-ast','compile','expand','parse','stringify'].map(n=>'lib/'+n+'.js').join('|'))throw Error('Unexpected braces guard manifest');
 const logicalModules=resolve(checkout,'node_modules');
 if(apply&&lstatSync(logicalModules).isSymbolicLink())throw Error('Refusing guard writes through a shared node_modules link');
 const modules=realpathSync(logicalModules),lock=JSON.parse(readFileSync(resolve(checkout,'package-lock.json'),'utf8'));
 const packages=Object.entries(lock.packages).filter(([p])=>p.endsWith('/braces'));
 if(!packages.length)throw Error('No locked braces package');
 const plans=[];
 for(const [name,pkg] of packages){
  if(!/^node_modules\/(?:[A-Za-z0-9@_.-]+\/)*braces$/.test(name)||pkg.version!==manifest.version)throw Error('Unreviewed braces lock path/version');
  const installed=realpathSync(resolve(checkout,name));
  if(!installed.startsWith(modules+sep)||JSON.parse(readFileSync(resolve(installed,'package.json'),'utf8')).version!==manifest.version)throw Error('Invalid installed braces package');
  for(const entry of manifest.files){
   if(!/^lib\/[a-z-]+\.js$/.test(entry.path))throw Error('Unsafe guard file path');
   const replacement=readFileSync(resolve(vendor,'files',entry.path));
   if(hash(replacement)!==entry.afterSha256)throw Error('Guard source integrity failure');
   const target=resolve(installed,entry.path),parent=realpathSync(dirname(target));
   if(!parent.startsWith(installed+sep)||(existsSync(target)&&lstatSync(target).isSymbolicLink()))throw Error('Guard target escaped installed package');
   if(apply&&existsSync(target)&&lstatSync(target).nlink!==1)throw Error('Refusing guard writes to hardlinked package file');
   const current=existsSync(target)?hash(readFileSync(target)):null;
   if(current===entry.afterSha256)continue;
   if(!apply||current!==entry.beforeSha256)throw Error('Braces guard missing or unreviewed installed bytes: '+name+'/'+entry.path);
   plans.push({target,replacement});
  }
 }
 // Preflight every installed package/file before any write; failures make npm ci fail closed.
 for(const {target,replacement} of plans){
  mkdirSync(dirname(target),{recursive:true});
  const temporary=target+'.guard-'+process.pid+'-'+createHash('sha256').update(target).digest('hex').slice(0,12);
  let created=false;try{writeFileSync(temporary,replacement,{flag:'wx',mode:0o644});created=true;renameSync(temporary,target);created=false;}finally{if(created)unlinkSync(temporary);}
 }
 if(apply){const checked=checkBracesGuard(checkout);return {...checked,updatedFiles:plans.length};}
 return {verified:true,packages:packages.length,version:manifest.version,advisoryDisposition:'open'};
}
export function verifyBracesGuard(){return checkBracesGuard();}
if(process.argv[1]&&existsSync(process.argv[1])&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
 if(!['apply','verify'].includes(process.argv[2]))throw Error('Expected apply or verify');
 console.log(JSON.stringify(checkBracesGuard(root,{apply:process.argv[2]==='apply'})));
}
