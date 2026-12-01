// Reads the configuration the Silo server hands the wallet page (feature flags, release state, node URL, EVM chain status)
// from the live page. Shared by capture-config.mjs (writes web/config.json) and preflight-funded-test.mjs (compares with it).
export async function captureWalletProps(origin='https://silo.trading'){
 if(origin!=='https://silo.trading')throw Error('Only the production wallet origin is captured.');
 const html=await (await fetch(`${origin}/app`,{headers:{'user-agent':'silo-android-build'}})).text();
 const match=html.match(/\.rsc\.push\(("(?:[^"\\]|\\.)*")\)/g)||[];
 let flight='';
 for(const m of match)flight+=JSON.parse(m.slice(m.indexOf('(')+1,-1));
 const at=flight.indexOf('{"paymentAuthority"');
 if(at<0)throw Error('Wallet props not found in the page; the page format changed.');
 let depth=0,end=-1,inString=false;
 for(let i=at;i<flight.length;i++){const c=flight[i];if(inString){if(c==='\\')i++;else if(c==='"')inString=false;continue;}if(c==='"')inString=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i+1;break;}}
 const props=JSON.parse(flight.slice(at,end));
 for(const key of ['configuration','launchpad','evmChains'])if(!(key in props))throw Error(`Missing ${key}`);
 if(props.configuration.mode!=='mainnet'||props.configuration.reviewedOrigin!==origin)throw Error('Unexpected configuration mode or origin.');
 return {props,html};
}
/** Stable text form of a JSON value (keys sorted), for comparing two captures. */
export const canonical=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(n=>[n,x[n]])):x);
