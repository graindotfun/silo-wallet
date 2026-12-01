/** Owner-approved trial identity/input caps, with technical overhead/slippage ceilings.
 * Each exact transaction still requires separate displayed cost/risk consent. Never V1 acceptance. */
import {PublicKey} from '@solana/web3.js';
import {SILO_RETIRED_REVIEW_ORIGIN,siloRetiredReviewOrigin} from './retired-review-origin.mjs';
export const SILO_TRIAL_ORIGIN=SILO_RETIRED_REVIEW_ORIGIN;
const SOL='So11111111111111111111111111111111111111112',USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const held=()=>{throw Error('Private SOL/USDC trial limits are missing, unapproved or differ.');};
const raw=(x,zero=false)=>{if(typeof x!=='string'||!/^(0|[1-9]\d{0,19})$/.test(x)||BigInt(x)>18446744073709551615n||!zero&&BigInt(x)===0n)held();return BigInt(x);};
export function siloPrivateTrialPolicy(env){
 if(!siloRetiredReviewOrigin(env?.SILO_ORIGIN)){if(env?.SILO_SWAP_TRIAL_POLICY!==undefined)held();return null;}
 let p;try{if(typeof env.SILO_SWAP_TRIAL_POLICY!=='string'||env.SILO_SWAP_TRIAL_POLICY.length>1024)held();p=JSON.parse(env.SILO_SWAP_TRIAL_POLICY);}catch{held();}
 const fields=['purpose','ownerApproved','owner','maxSolInputRaw','maxUsdcInputRaw','maxNetworkFeeRaw','maxAccountRentRaw','slippageBps'];
 if(!p||Array.isArray(p)||Object.keys(p).sort().join('|')!==fields.sort().join('|')||p.purpose!=='sol-usdc-trial-v1'||p.ownerApproved!==true||typeof p.owner!=='string'||p.owner.length<32||p.owner.length>44)held();
 try{if(String(new PublicKey(p.owner))!==p.owner)held();}catch{held();}
 raw(p.maxSolInputRaw);raw(p.maxUsdcInputRaw);const fee=raw(p.maxNetworkFeeRaw),rent=raw(p.maxAccountRentRaw,true);
 if(fee<5000n||fee>100000n||rent>10000000n||!Number.isInteger(p.slippageBps)||p.slippageBps<10||p.slippageBps>300)held();
 // Global release readiness must not silently unlock native wallets or transfers in this trial.
 if(env.SILO_XMR_ENABLED!=='false'||env.SILO_ZEC_ENABLED!=='false'||env.SILO_SOLANA_TRANSFERS_ENABLED!=='false'||env.SILO_GET_XMR_ENABLED!=='false'||env.SILO_SWAP_FEE_COLLECTION_ENABLED!=='false')held();
 return Object.freeze(p);
}
export function assertSiloPrivateTrialTerms(env,terms,slippageBps){
 const p=siloPrivateTrialPolicy(env);if(!p)return true;
 const forward=terms.inputMint===SOL&&terms.outputMint===USDC,reverse=terms.inputMint===USDC&&terms.outputMint===SOL;
 if(!forward&&!reverse||terms.taker!==p.owner||slippageBps!==p.slippageBps||raw(terms.amount)>raw(forward?p.maxSolInputRaw:p.maxUsdcInputRaw))held();return true;
}
export function assertSiloPrivateTrialCosts(env,review){const p=siloPrivateTrialPolicy(env);if(p&&(raw(review.networkFeeRaw)>raw(p.maxNetworkFeeRaw)||raw(review.createdTokenAccountRentRaw,true)>raw(p.maxAccountRentRaw,true)))held();return true;}
export function siloPrivateTrialReady(env){try{return siloPrivateTrialPolicy(env)!==null;}catch{return false;}}
/** Historical read-only reconciliation remains available; new trial actions use managed-v1 only. */
export function assertSiloPrivateTrialProtocol(env,protocol,{signed=false}={}){if(siloRetiredReviewOrigin(env?.SILO_ORIGIN)&&protocol!==(signed?'silo-jupiter-managed-signed-v1':'managed-v1'))held();return true;}

/** Source ceiling for the first experiment, independent of any supplied report. */
export function siloPrivateTrialLimitsReady(env){try{const p=siloPrivateTrialPolicy(env);return Boolean(p&&env.SILO_NETWORK==='mainnet'&&env.SILO_SOLANA_NETWORK==='mainnet-beta'&&env.SILO_WORKER_ONLY==='true'&&env.SILO_SWAP_EXECUTION_MODE==='managed-order'&&BigInt(p.maxSolInputRaw)<=1000000n&&BigInt(p.maxUsdcInputRaw)<=100000n&&BigInt(p.maxNetworkFeeRaw)<=100000n&&BigInt(p.maxAccountRentRaw)<=4078560n&&p.slippageBps===50);}catch{return false;}}

export function assertSiloPrivateTrialCapture(env,capture){if(siloRetiredReviewOrigin(env?.SILO_ORIGIN)&&capture?.fees?.providerTotalFeeBps>100)held();return true;}
