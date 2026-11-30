# Token escrow program (USDC <-> XMR test swap)

**Devnet and test assets only. Not audited. Not deployed on mainnet.**

The Solana escrow behind the USDC / XMR TEST panel of the wallet: an Anchor program that holds a classic SPL token
instead of SOL. It is the token twin of `../program/` (the SOL escrow); comments in the source that say
`prototypes/xmr-sol-atomic-swap/program` mean that directory. Licence: MIT, as declared in `Cargo.toml`.

- Devnet program id: `BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih`
- Since 30 Nov 2026 the devnet program runs the Docker build of this directory. sha256 of the program bytes with trailing zero
  bytes removed (353,153 bytes, the `solana-verify` hash): `136a52098e8757b6b75c9b72c04971639e5c923580c1c9710da5a3ae48d00a96`
- **The program can still be changed:** it has a single upgrade authority, `9CnvyKx9RHCLFyHtkxA81oMxidfjMo7oiBtN5srrC7Yq`,
  not a multisig.

## Rebuild and compare

Docker on Linux x86_64 (or amd64 emulation), `solana-verify` 0.5.2, the same digest-pinned image as `../program/`.
Run inside `token-program/`, without a path argument:

```bash
cargo install solana-verify --version =0.5.2 --locked
shasum -a 256 Cargo.toml Cargo.lock src/lib.rs
#   4a016e49090739978a1b3579ee7a0087d9443fce574448dc0745909b313b6f77  Cargo.toml
#   47c9361b91913eae8a50cbbdd1b6907eb484afae6adf2df28f19a545d0e593f0  Cargo.lock
#   70c8892e0031eebd2903ede7db97f0bd7ecdd04b3f99bc7b54da7d27d663b120  src/lib.rs
solana-verify build --library-name xmr_token_swap \
  --base-image solanafoundation/solana-verifiable-build@sha256:12fd4c0a0790f0fc41ef74b0cdb6bccc167ba6137eb1adb749bac649481c86bd
solana-verify get-executable-hash target/deploy/xmr_token_swap.so
solana-verify get-program-hash -u devnet BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih
```

The two last lines must print the hash above. We ran the build twice from a clean copy (amd64 emulation on an Apple
machine) with identical output, and compared that output with the devnet bytes. Nobody outside the project has repeated it.

Tests (`tests/`) run against a built `.so` (`SBF_OUT_DIR=target/deploy cargo test`): 38 passed on the Docker build above.
The swap maker for this panel and its host are not part of this repository.
