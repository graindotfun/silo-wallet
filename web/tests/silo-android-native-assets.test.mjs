import test from 'node:test';import assert from 'node:assert/strict';
import {nativeAssetProblems} from '../apps/silo-android/native-assets.mjs';
const local=new Map([['assets/shell.js',Buffer.from('shell')],['assets/silo-clipboard.js',Buffer.from('clip')]]);
const pkg=files=>({names:Object.keys(files),read:n=>Buffer.from(files[n])});
test('identical native scripts pass',()=>{const p=pkg({'assets/shell.js':'shell','assets/silo-clipboard.js':'clip'});assert.deepEqual(nativeAssetProblems(p.names,local,p.read),[]);});
test('tampered clipboard script is rejected',()=>{const p=pkg({'assets/shell.js':'shell','assets/silo-clipboard.js':'clip2'});assert.deepEqual(nativeAssetProblems(p.names,local,p.read),['Different bytes: assets/silo-clipboard.js']);});
test('missing clipboard script is rejected',()=>{const p=pkg({'assets/shell.js':'shell'});assert.deepEqual(nativeAssetProblems(p.names,local,p.read),['Missing from package: assets/silo-clipboard.js']);});
test('an extra native script is rejected',()=>{const p=pkg({'assets/shell.js':'shell','assets/silo-clipboard.js':'clip','assets/extra.js':'x'});assert.deepEqual(nativeAssetProblems(p.names,local,p.read),['Extra native asset in package: assets/extra.js']);});
test('only the two exact ART profile names are excluded; any other dexopt file is rejected',()=>{const p=pkg({'assets/shell.js':'shell','assets/silo-clipboard.js':'clip','assets/dexopt/baseline.prof':'p','assets/dexopt/baseline.profm':'m','assets/dexopt/extra.js':'x'});assert.deepEqual(nativeAssetProblems(p.names,local,p.read),['Extra native asset in package: assets/dexopt/extra.js']);});
