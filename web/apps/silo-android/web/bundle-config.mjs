// Module aliases of the Android wallet bundle, shared by build.mjs and list-sources.mjs. Same aliases as the web wallet build.
import {join,sep} from 'node:path';
// The prod profile replaces the test-network signer with its held stand-in, exactly as the web wallet's production build does
// (vite.config.ts unless SILO_BUILD_TEST_NETWORK_SIGNING=true). Only the test profile (devnet + stagenet, profiles.mjs) keeps
// the real test-network signer, as the web wallet's test build does.
export function bundleAliases(repo,configPath=join(repo,'apps/silo-android/web/config.json'),profile='prod'){
 const at=p=>join(repo,p);
 return [
  {find:/^silo-mobile-config$/,replacement:configPath},
  ...(profile==='test'?[]:[{find:/^(\.\/|@\/lib\/silo\/)native-keyring-testnet\.mjs$/,replacement:at('lib/silo/native-keyring-testnet.held.mjs')}]),
  {find:/^@\/lib\/research\/regtest-(report|state)\.json$/,replacement:at('data/lab-display.json')},
  {find:/^buffer$/,replacement:at('node_modules/buffer/index.js')},
  {find:/^bigint-buffer$/,replacement:at('vendor/bigint-buffer-js/index.cjs')},
  {find:/^@\//,replacement:repo.split(sep).join('/')+'/'}];
}
/** Folders and files copied into the bundle unchanged from public/. */
export const COPIED_DIRS=['silo-sdk','silo-icons','fonts'];
// Only the brand images the wallet screens name; public/brand also holds site and marketing images the app never shows.
export const COPIED_FILES=['theme-init.js',...['silo-logo.svg','silo-symbol.svg','silo-symbol-dark.svg','silo-connected-logo.svg','silo-connected-logo-dark.svg','grain-token.png'].map(f=>'brand/'+f)];
