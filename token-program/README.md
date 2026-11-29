# Token escrow program (USDC <-> XMR test swap)

**Devnet and test assets only. Not audited. Not deployed on mainnet.**

The Solana escrow behind the USDC / XMR TEST panel of the wallet: an Anchor program that holds a classic SPL token
instead of SOL. It is the token twin of `../program/` (the SOL escrow); comments in the source that say
`prototypes/xmr-sol-atomic-swap/program` mean that directory. Licence: MIT, as declared in `Cargo.toml`.

- Devnet program id: `BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih`
- sha256 of the deployed devnet bytecode (trailing zero bytes removed), read on 30 Nov 2026: `68a644bf06b4f1593986fc0d04db341f1870649baadc40d42fc8b05e11afc051`
- That equals the build file kept from 23 Nov 2026, and the source here has not changed since it was first committed that day.
- **What is not proven:** that a clean build of this source gives those bytes. There is no pinned, reproducible (Docker)
  build for this program yet, unlike `../program/`.
- **The program can still be changed:** it has a single upgrade authority, `9CnvyKx9RHCLFyHtkxA81oMxidfjMo7oiBtN5srrC7Yq`,
  not a multisig.

Read the on-chain bytes yourself:

```
solana program dump BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih onchain.so -u devnet
```

Tests (`tests/`) run against a built `.so`: `cargo build-sbf && cargo test`. They were not re-run for this publication.
The swap maker for this panel and its host are not part of this repository.
