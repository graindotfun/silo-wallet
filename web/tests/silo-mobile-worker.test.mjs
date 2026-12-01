import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const origin='https://silo-mobile-review.example.test';
const report={testOrigin:origin,assets:[{path:'index.html'},{path:'csp-probe.html'},{path:'silo-sdk/fixture.js'}]};
const code=(await readFile(new URL('../scripts/silo/mobile-review-worker.mjs',import.meta.url),'utf8')).replace('import report from "./candidate-report.json" with {type:"json"};','const report='+JSON.stringify(report)+';');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
test('review document avoids canonical redirect and delivers strict isolation policy',async()=>{
 let fetched;const env={ASSETS:{fetch:async request=>{fetched=new URL(request.url).pathname;return fetched==='/index.html'?new Response(null,{status:307,headers:{Location:'/'}}):new Response('<html></html>',{headers:{'Content-Type':'text/html'}});}}};
 const r=await worker.fetch(new Request(origin+'/silo'),env);assert.equal(fetched,'/');assert.equal(r.status,200);assert.equal(r.headers.get('Location'),null);assert.equal(r.headers.get('Cross-Origin-Opener-Policy'),'same-origin');assert.equal(r.headers.get('Cross-Origin-Embedder-Policy'),'require-corp');assert.equal(r.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.ok(!r.headers.get('Content-Security-Policy').includes("'unsafe-eval'"));assert.ok(r.headers.get('Content-Security-Policy').includes("'wasm-unsafe-eval'"));
});
test('review worker refuses foreign origin, writes and unpublished source files',async()=>{
 const env={ASSETS:{fetch:async()=>{throw Error('must not fetch');}}};
 for(const [url,method,status]of[['https://other.example/silo','GET',403],[origin+'/silo','POST',405],[origin+'/source.tar.gz','GET',404]])assert.equal((await worker.fetch(new Request(url,{method}),env)).status,status);
});

test('self-test document serves both approved paths directly with isolation headers',async()=>{
 for(const path of ['/csp-probe.html','/csp-probe','/silo-probe']){
  let fetched;const env={ASSETS:{fetch:async request=>{fetched=new URL(request.url).pathname;return fetched==='/csp-probe.html'?new Response(null,{status:307,headers:{Location:'/csp-probe'}}):new Response('<html>dummy tests</html>',{headers:{'Content-Type':'text/html'}});}}};
  const r=await worker.fetch(new Request(origin+path),env);assert.equal(fetched,'/csp-probe');assert.equal(r.status,200);assert.equal(r.headers.get('Location'),null);assert.equal(r.headers.get('Cross-Origin-Embedder-Policy'),'require-corp');assert.equal(await r.text(),'<html>dummy tests</html>');
 }
});
