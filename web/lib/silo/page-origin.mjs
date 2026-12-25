/** The origin the wallet rules compare with the reviewed release.
 * On every website this is `location.origin`, unchanged. The store build of the iPhone app serves the same reviewed bundle from its own scheme, where a
 * browser engine may report the origin as "null"; only that build is compiled with __SILO_IPHONE_RELEASE_ORIGIN__ (apps/silo-android/web/build.mjs), and
 * only its own page, by scheme and host, then stands for the release named there. It is used for rules inside the app, never sent to a server: the
 * app's requests carry its own name (lib/silo/app-boundary.mjs). */
export const SILO_IPHONE_PAGE='silo-app://app';
const here=()=>typeof location==='undefined'?null:location;
export function siloPageOrigin(loc=here()){
 if(!loc)return '';
 // eslint-disable-next-line no-undef -- compile-time constant of the iPhone store build only
 if(typeof __SILO_IPHONE_RELEASE_ORIGIN__==='string'&&typeof loc.protocol==='string'&&typeof loc.host==='string'&&`${loc.protocol}//${loc.host}`===SILO_IPHONE_PAGE)return __SILO_IPHONE_RELEASE_ORIGIN__;
 return typeof loc.origin==='string'?loc.origin:'';
}

/** The name a node must allow. In the iPhone app the page is not a website: WebKit sends the app's own scheme. */
export const ownNodeCaller=(loc=here())=>loc?.protocol==='silo-app:'?'silo-app://app':'https://silo.trading';
