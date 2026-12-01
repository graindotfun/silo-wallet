/** createSyncClient transport over device-signed requests (signed-request.mjs). Never sends cookies or credentials,
 * never follows redirects, and keeps the signed session reference out of the sync client's own storage. */
import {SIGNED_AUTH_PATHS,SIGNED_HEADERS,SIGNED_PREFIX,canonicalQuery,contentDigest,signBase,signingBase} from './signed-request.mjs';

const ID=/^[a-f0-9]{32}$/;
/** @param {{accountOrigin: string, deviceKeys: any, requestOrigin?: string, fetcher?: typeof fetch}} options */
export function signedTransport({accountOrigin,deviceKeys,requestOrigin=globalThis.location?.origin,fetcher=globalThis.fetch?.bind(globalThis)}){
 const account=new URL(accountOrigin);
 if(account.origin!==accountOrigin||account.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(account.hostname))throw Error('Exact HTTPS account origin required.');
 if(typeof requestOrigin!=='string'||!requestOrigin||typeof fetcher!=='function'||!deviceKeys)throw Error('Signed transport needs its request origin, fetcher and device key store.');
 return async({method,path,query,body,signal})=>{
  const url=new URL(accountOrigin+SIGNED_PREFIX+path);for(const [key,value]of Object.entries(query??{}))url.searchParams.set(key,String(value));
  const text=body!==undefined?JSON.stringify(body):undefined,auth=method==='POST'&&SIGNED_AUTH_PATHS.includes(path);
  const key=await deviceKeys.key(),session=auth?null:await deviceKeys.session();
  // No local signed session: answer like the server would, without sending anything.
  if(!auth&&!session)return {status:401,body:{error:'device-signature'}};
  const created=Date.now(),seq=auth?1:await deviceKeys.nextSeq(session.sessionRef),digest=text!==undefined?await contentDigest(text):null;
  const base=signingBase({accountOrigin,requestOrigin,method,path:url.pathname,query:canonicalQuery(url.searchParams),digest,accountId:session?.accountId??null,deviceId:session?.deviceId??null,sessionRef:session?.sessionRef??null,deviceKey:auth?key.deviceKey:null,created,seq});
  const headers={[SIGNED_HEADERS.created]:String(created),[SIGNED_HEADERS.seq]:String(seq),[SIGNED_HEADERS.signature]:await signBase(key.privateKey,base),
   ...(auth?{[SIGNED_HEADERS.deviceKey]:key.deviceKey}:{[SIGNED_HEADERS.accountId]:session.accountId,[SIGNED_HEADERS.deviceId]:session.deviceId,[SIGNED_HEADERS.session]:session.sessionRef}),
   ...(digest?{[SIGNED_HEADERS.digest]:digest,'content-type':'application/json'}:{})};
  const response=await fetcher(url.href,{method,headers,body:text,signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',mode:'cors'});
  const out={status:response.status,body:await response.json().catch(()=>null)};
  if(path==='/auth/verify'&&auth&&out.status===200){
   const {accountId,deviceId,sessionRef,expiresAt}=out.body??{};
   if(!ID.test(accountId??'')||!ID.test(deviceId??'')||!ID.test(sessionRef??'')||!Number.isSafeInteger(expiresAt))return {status:502,body:{error:'signed-session'}};
   await deviceKeys.setSession({accountId,deviceId,sessionRef,expiresAt});
   out.body={accountId,deviceId,token:'signed-session'};
  }
  if(path==='/auth/logout'&&method==='POST'&&out.status<500)await deviceKeys.clearSession();
  return out;
 };
}
