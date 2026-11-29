// The user's TEST-ASSETS wallet for the USDC <-> XMR swap: a Solana devnet key and a Monero stagenet key pair, generated on the
// user's own device and never sent anywhere. It holds only test tokens with no value. It is deliberately separate from any real
// wallet: no real key ever signs on a test network (Silo owner decision, 21 Oct 2026), and test keys never touch mainnet.
import { Keypair } from '@solana/web3.js';
import nacl from 'tweetnacl';
import { randomScalar, pub, toLE, hex, unhex, moneroAddress, fromLE } from '../silo/atomic-swap/keys.mjs';
import { verifyUsdcRefunderTx } from '../silo/atomic-swap/token-refunder-tx.mjs';
import { Buffer } from 'buffer';

export const TEST_WALLET_KIND = 'usdc-xmr-test-wallet-v1';

export function newTestWallet() {
  const sol = Keypair.generate(), s = randomScalar(), v = randomScalar();
  return { kind: TEST_WALLET_KIND, network: { solana: 'devnet', monero: 'stagenet' }, createdAt: Date.now(),
    sol: { secret: hex(sol.secretKey), address: sol.publicKey.toBase58() },
    xmr: { spend: hex(toLE(s)), view: hex(toLE(v)), address: moneroAddress(pub(s), pub(v), 'stagenet'), restoreHeight: null } };
}

/** Checks a stored or imported test wallet: shape, test networks, and that every address is derived from its own keys. */
export function checkTestWallet(w) {
  if (!w || w.kind !== TEST_WALLET_KIND || w.network?.solana !== 'devnet' || w.network?.monero !== 'stagenet') throw new Error('Not a test-assets wallet.');
  const sol = Keypair.fromSecretKey(unhex(w.sol.secret));
  if (sol.publicKey.toBase58() !== w.sol.address) throw new Error('Test wallet Solana key does not match its address.');
  if (!/^[0-9a-f]{64}$/.test(w.xmr.spend) || !/^[0-9a-f]{64}$/.test(w.xmr.view)) throw new Error('Test wallet Monero keys are malformed.');
  if (moneroAddress(pub(fromLE(unhex(w.xmr.spend))), pub(fromLE(unhex(w.xmr.view))), 'stagenet') !== w.xmr.address) throw new Error('Test wallet Monero keys do not match its address.');
  return w;
}

/**
 * The only signer of the test wallet's Solana key: it signs exactly the three reviewed USDC swap layouts (lock_strict, set_ready_strict,
 * refund_strict on the pinned devnet program and mint), each checked against the swap record first. Nothing else can be signed.
 */
export function testWalletSigner(w, { now = () => Math.floor(Date.now() / 1000) } = {}) {
  const address = w.sol.address;
  return (encoded, expected) => {
    if (expected?.asset !== 'usdc') throw new Error('The test wallet signs only USDC swap steps.');
    const tx = verifyUsdcRefunderTx('devnet', encoded, expected, { address, now: now() });
    const secret = unhex(w.sol.secret);
    try {
      const pair = nacl.sign.keyPair.fromSecretKey(secret);
      tx.signatures[0] = nacl.sign.detached(tx.message.serialize(), pair.secretKey);
      return Buffer.from(tx.serialize()).toString('base64');
    } finally { secret.fill(0); }
  };
}
