// Compares two APK files byte for byte, and when they differ says exactly which entries differ.
// Usage: node apps/silo-android/compare-apk.mjs <a.apk> <b.apk>
// Meant for two UNSIGNED release APKs built from the same commit on two machines. Identical files cover everything
// inside the APK: the compiled Kotlin shell (classes.dex), the manifest, resources and the wallet bundle.
// Signed APKs differ in their signature by design: for those the script says whether everything except the signature
// files matches (exit code 2). It never judges who signed a file.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const [a,b]=process.argv.slice(2);
if(!a||!b)throw Error('Usage: compare-apk.mjs <a.apk> <b.apk>');
const sha=x=>createHash('sha256').update(x).digest('hex');
const A=readFileSync(a),B=readFileSync(b);
console.log(`${sha(A)}  ${A.length} bytes  ${a}`);
console.log(`${sha(B)}  ${B.length} bytes  ${b}`);
if(A.equals(B)){console.log('IDENTICAL: the two files are the same, byte for byte.');process.exit(0);}
const names=f=>execFileSync('unzip',['-Z1',f],{maxBuffer:1<<26}).toString().split('\n').filter(n=>n&&!n.endsWith('/'));
// unzip treats [ ] * ? and \\ in a name as a pattern: escape them so exactly one entry is read.
const entry=(f,n)=>sha(execFileSync('unzip',['-p',f,n.replace(/[\\[\]*?]/g,'\\$&')],{maxBuffer:1<<28}));
const na=names(a),nb=names(b),sb=new Set(nb),sa=new Set(na);
const sig=n=>/^META-INF\/([^/]+\.(SF|RSA|DSA|EC)|MANIFEST\.MF)$/.test(n);
let diff=0,sigDiff=0;
const note=(label,n)=>{console.log(label,n);if(sig(n))sigDiff++;else diff++;};
for(const n of na){if(!sb.has(n))note('Only in first: ',n);else if(entry(a,n)!==entry(b,n))note('Different content:',n);}
for(const n of nb)if(!sa.has(n))note('Only in second:',n);
const content=x=>x.filter(n=>!sig(n));
if(content(na).join('\n')!==content(nb).join('\n')&&content(na).sort().join('\n')===content(nb).sort().join('\n'))console.log('Same entries, different order inside the zip.');
if(diff){console.log(`DIFFERENT: ${diff} entr${diff===1?'y':'ies'} differ (of ${na.length}), not counting ${sigDiff} signature file(s).`);process.exit(1);}
// Exit code 2: the app content matches, the files differ only by signing (or zip layout). The signature itself is not judged here.
console.log(sigDiff?`SAME CONTENT, DIFFERENT SIGNATURE: every entry except ${sigDiff} signature file(s) matches. Who signed the file is not checked here (use apksigner verify --print-certs).`:'DIFFERENT FILES, SAME ENTRY CONTENTS: every entry matches; the difference is in zip layout, alignment or the signing block.');
process.exit(2);
