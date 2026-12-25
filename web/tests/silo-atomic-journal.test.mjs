import test from 'node:test';import assert from 'node:assert/strict';
import {createSiloConversionRecovery} from '../lib/silo/conversion-recovery.mjs';
const swapId='ab'.repeat(32),record={kind:'silo-atomic-xmr-sol-v1',swapId,status:'maker-locked',a:'11'.repeat(32)};
test('atomic swap records are saved, revised and restored from the encrypted backup next to conversion handles',async()=>{
 const journal=await createSiloConversionRecovery({passphrase:'correct horse battery staple'});
 await journal.remember('handle-1');
 await journal.saveAtomic(record);await journal.saveAtomic({...record,status:'xmr-locked'});
 assert.equal(journal.atomicRecords().length,1);assert.equal(journal.atomicRecords()[0].status,'xmr-locked');
 const live=journal.atomicRecords();live[0].status='tampered';assert.equal(journal.atomicRecords()[0].status,'xmr-locked');
 const backup=await journal.backup();assert.equal(JSON.stringify(backup).includes('11'.repeat(32)),false,'secret scalar must not appear in the encrypted backup');
 journal.close();
 const reopened=await createSiloConversionRecovery({passphrase:'correct horse battery staple',snapshot:backup});
 assert.deepEqual(reopened.handles(),['handle-1']);assert.equal(reopened.atomicRecords()[0].status,'xmr-locked');assert.equal(reopened.atomicRecords()[0].a,'11'.repeat(32));
 await reopened.saveAtomic({...record,status:'done'});assert.equal(reopened.atomicRecords()[0].status,'done');
 reopened.close();
 await assert.rejects(createSiloConversionRecovery({passphrase:'wrong passphrase value',snapshot:backup}));
});
test('a malformed swap record is refused and nothing is saved',async()=>{
 const journal=await createSiloConversionRecovery({passphrase:'correct horse battery staple'});
 await assert.rejects(journal.saveAtomic({swapId:'short',kind:'x'}));await assert.rejects(journal.saveAtomic(null));
 assert.equal(journal.atomicRecords().length,0);journal.close();
});
test('R2-H6: once a payment may have gone out, no later save (an older copy from the swap loop) clears that flag',async()=>{
 const journal=await createSiloConversionRecovery({passphrase:'correct horse battery staple'});
 await journal.saveAtomic(record);await journal.saveAtomic({...record,fundingAttempted:1_800_000_000_000});
 await journal.saveAtomic({...record,status:'watching'});          // the driver's in-memory copy never saw the flag
 assert.equal(journal.atomicRecords()[0].fundingAttempted,1_800_000_000_000);assert.equal(journal.atomicRecords()[0].status,'watching');
 const reopened=await createSiloConversionRecovery({passphrase:'correct horse battery staple',snapshot:await journal.backup()});
 assert.equal(reopened.atomicRecords()[0].fundingAttempted,1_800_000_000_000,'the flag survives a reload');
 journal.close();reopened.close();
});
test('when a running swap last changed: the steps count, watching does not, a finished swap is gone, and the time travels in the file',async()=>{
 const {siloSwapRunning,publishSwapChange,swapChangeSnapshot,subscribeSwapChange}=await import('../lib/silo/swap-in-file.mjs'),real=Date.now;let clock=1_800_000_000_000;Date.now=()=>clock;
 try{
  const passphrase='correct horse battery staple',journal=await createSiloConversionRecovery({passphrase}),at=()=>journal.atomicChangedAt(siloSwapRunning);
  assert.equal(at(),0);await journal.saveAtomic(record);assert.equal(at(),clock);const first=clock;
  clock+=1000;await journal.saveAtomic({...record,xmrConfirmations:3,historyCursor:'x',noLockSeenAt:5,recoveryAttemptAt:6});assert.equal(at(),first,'a new confirmation is not a new step');
  clock+=1000;await journal.saveAtomic({...record,status:'watching'});assert.equal(at(),clock);const step=clock;
  clock+=1000;const reopened=await createSiloConversionRecovery({passphrase,snapshot:await journal.backup()});assert.equal(reopened.atomicChangedAt(siloSwapRunning),step);reopened.close();
  for(const kind of ['silo-atomic-sol-xmr-v1','silo-atomic-xmr-usdc-v1','silo-atomic-usdc-xmr-v1'])assert.equal(siloSwapRunning({kind,status:'watching'}),true,kind);
  await journal.saveAtomic({...record,status:'done'});assert.equal(at(),0);journal.close();
 }finally{Date.now=real;}
 let heard=0;const stop=subscribeSwapChange(()=>heard++);publishSwapChange(5);publishSwapChange(5);publishSwapChange(null);stop();publishSwapChange(7);publishSwapChange(null);assert.equal(heard,2);assert.equal(swapChangeSnapshot(),null);
});
test('the wallet screen tells the lost-phone page about every saved step of a swap, and stops when Monero locks',async()=>{
 const {readFile}=await import('node:fs/promises'),zone=await readFile(new URL('../components/silo-native-zone.tsx',import.meta.url),'utf8'),page=await readFile(new URL('../components/silo-phone-lost.tsx',import.meta.url),'utf8');
 const saves=zone.match(/await journal\.saveAtomic\([^)]*\);/g)??[],told=zone.match(/await journal\.saveAtomic\([^)]*\);(?:if\(current\(\)\))?tellSwaps\(\);/g)??[];
 assert.ok(saves.length>=2);assert.equal(told.length,saves.length,'a save of a swap that tells nobody');
 assert.match(zone,/if\(!shelfOpen\)return;publishSwapChange\(.*return\(\)=>publishSwapChange\(null\);\},\[shelfOpen\]\)/);
 assert.match(page,/useSyncExternalStore\(subscribeSwapChange,swapChangeSnapshot/);assert.match(page,/phoneLost\(\{[^}]*swapAt/);
});
