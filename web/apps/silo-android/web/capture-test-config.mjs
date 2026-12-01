// Writes config.test.json: the wallet page props for the TEST profile (Solana devnet, Monero stagenet), computed with the same
// server functions the wallet page uses (app/app/page.tsx), from a fixed test environment below. No secret is involved: the
// values are public test settings. The result is checked by profiles.mjs, so a mainnet value here fails the build.
// Usage: node apps/silo-android/web/capture-test-config.mjs
import {readFile,writeFile} from 'node:fs/promises';
import {siloConfiguration} from '../../../lib/silo/config.mjs';
import {siloPaymentAuthority} from '../../../lib/silo/payment-authority.mjs';
import {siloEvmChainStatus} from '../../../lib/silo/evm.mjs';
import {siloUnsignedPreviewEnabled} from '../../../lib/silo/jupiter-preview-unsigned.mjs';
import {siloLaunchpadBase} from '../../../lib/silo/wallet-host.mjs';
import {assertSiloMobileProfile,SILO_STAGENET_NODES} from './profiles.mjs';
const json=async p=>JSON.parse(await readFile(new URL(p,import.meta.url),'utf8'));
const xmr=await json('../../../lib/silo/xmr-sdk-manifest.json'),zec=await json('../../../lib/silo/zec-sdk-manifest.json');
// The same values as the local test server's .dev.vars (docs/silo-android/MOBILE_BUILDS.md). Test networks only.
export const SILO_MOBILE_TEST_ENV=Object.freeze({SILO_ENABLED:'true',SILO_XMR_ENABLED:'true',SILO_NETWORK:'test',SILO_SOLANA_NETWORK:'devnet',
 SILO_SOLANA_DEVNET_TRANSFERS_ENABLED:'true',SILO_XMR_NODE_URL:SILO_STAGENET_NODES[0],SILO_BETA_ACCESS:'open',SILO_BETA_CAP_SOL:'0.25',SILO_BETA_CAP_XMR:'0.1'});
const env={...SILO_MOBILE_TEST_ENV};
const configuration=siloConfiguration(env,{commit:'mobile-test',assets:{xmr,zec}});
const props={paymentAuthority:siloPaymentAuthority(env,{accountRuntime:false}),accountNewWalletEnabled:false,accountEnabled:false,configuration,
 launchpad:siloLaunchpadBase(undefined),evmChains:siloEvmChainStatus(env),previewEnabled:siloUnsignedPreviewEnabled(env,undefined)};
const out={capturedAt:new Date().toISOString(),source:'capture-test-config.mjs (test networks only)',props};
assertSiloMobileProfile('test',out);
await writeFile(new URL('config.test.json',import.meta.url),JSON.stringify(out,null,1)+'\n');
console.log('Test configuration: mode',configuration.mode,'solana',configuration.solana.network,'node',configuration.xmrNode);
