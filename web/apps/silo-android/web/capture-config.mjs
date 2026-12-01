// Captures the configuration the Silo server hands the wallet page (feature flags, release state, node URL, EVM chain status)
// from the live page, so the app bundle carries the same values the web wallet gets. The server stays the authority at
// runtime: its API still enforces release, pause and caps. Usage: node capture-config.mjs [origin]
import {writeFile} from 'node:fs/promises';
import {captureWalletProps} from './capture-lib.mjs';
import {withSiloAppOverrides} from './profiles.mjs';
const origin=process.argv[2]||'https://silo.trading';
const props=withSiloAppOverrides((await captureWalletProps(origin)).props);
await writeFile(new URL('config.json',import.meta.url),JSON.stringify({capturedAt:new Date().toISOString(),source:`${origin}/app`,props},null,1)+'\n');
console.log('Captured wallet props:',Object.keys(props).join(','),'mode',props.configuration.mode);
