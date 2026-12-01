// Test-network signing for a devnet Silo Solana key (V1 test-network stage, 19 October 2026). This module exists only in
// test builds: a production build resolves './native-keyring-testnet.mjs' to './native-keyring-testnet.held.mjs' (see
// vite.config.ts, SILO_BUILD_TEST_NETWORK_SIGNING), so the mainnet beta carries no code path that signs on a test network
// (owner decision, 21 October 2026, after the security review of the test-network stage, part 2).
//
// A devnet key signs exactly one of two reviewed layouts, the devnet transfer or the pinned devnet trade, each rebuilt and
// compared byte for byte by its inspector, with this wallet as owner. A mainnet key never takes this path.
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import {VersionedTransaction} from '@solana/web3.js';
import {Buffer} from 'buffer';
import {inspectSiloTransfer} from './solana-transfer.mjs';
import {inspectSiloDevnetTrade} from './devnet-trade/cpmm.mjs';
import {verifySiloAtomicRefunderTx} from './atomic-swap/refunder-tx.mjs';

/** Present in a built bundle only when test-network signing was compiled in; scripts/verification/silo-build-capabilities.mjs looks for it. */
export const SILO_TEST_NETWORK_SIGNING_MARKER='silo-testnet-signing-v1';
export const SILO_TEST_NETWORK_SIGNING_BUILD=true;

export function signTestNetworkTransaction({chain,network,address,secret,assert,encoded,atomic=null}){
 assert();if(chain!=='solana'||network!=='devnet')throw Error('Only devnet Solana wallets sign on this path.');
 // The marker is part of the live code, not only an export, so a bundle that carries this path carries the marker.
 if(typeof encoded!=='string')throw Error(`${SILO_TEST_NETWORK_SIGNING_MARKER}: an encoded transaction is required.`);
 let tx,owner=null;
 // SOL -> XMR swap steps carry their record; they are checked by the same exact-layout verifier as on mainnet.
 if(atomic){tx=verifySiloAtomicRefunderTx(encoded,atomic,{address,now:Math.floor(Date.now()/1000)});owner=address;}
 else{tx=VersionedTransaction.deserialize(Buffer.from(encoded,'base64'));
 try{owner=inspectSiloDevnetTrade(tx,{network:'devnet'}).terms.owner;}catch{try{owner=inspectSiloTransfer(tx,{network:'devnet'}).terms.owner;}catch{throw Error('Only a reviewed devnet transfer or the pinned devnet trade can be signed.');}}}
 if(owner!==address)throw Error('The transaction belongs to another wallet.');
 const pair=nacl.sign.keyPair.fromSeed(secret);
 try{assert();if(bs58.encode(pair.publicKey)!==address)throw Error('Native signer changed.');tx.signatures[0]=nacl.sign.detached(tx.message.serialize(),pair.secretKey);return Buffer.from(tx.serialize()).toString('base64');}
 finally{pair.secretKey.fill(0);}
}
