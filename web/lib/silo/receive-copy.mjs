/** The words on the iPhone app's Receive screen: whose address this is, whether it is test money, and one line on what to send
 * to it. `asset` and `network` are the labels the wallet's own receive block already shows. */
const TEST=/devnet|testnet|stagenet|signet|regtest|sepolia|amoy|hoodi/i;
export function siloReceiveCopy(asset,network,note=''){
 const test=TEST.test(`${asset} ${network}`);
 if(/^SOL\b/.test(asset))return {name:'Solana',test,hint:test?'Send only test SOL or test tokens here, on Solana devnet.':'Send only SOL or Solana tokens here, on Solana.'};
 if(/^XMR\b/.test(asset))return {name:'Monero',test,hint:note||(test?'Send only test Monero here, on stagenet.':'Send only Monero (XMR) here.')};
 const name=network&&!TEST.test(network)?network:asset.split(' / ').pop().replace(/ (tokens|coins)$/,'');
 return {name:/bitcoin/i.test(asset)?'Bitcoin':name,test,hint:note||`Send only ${asset} here, on ${network}.`};
}
