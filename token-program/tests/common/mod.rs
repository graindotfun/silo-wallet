//! Shared bank-test helpers for the token escrow (both families). Everything runs in solana-program-test with the real SBF
//! binary and the real classic SPL Token program; no network, no wallet. Mints and token accounts are written directly into the
//! bank, then every escrow step goes through real transactions.
#![allow(dead_code)]
use anchor_lang::solana_program::{program_option::COption, program_pack::Pack};
use anchor_lang::{AccountDeserialize, Discriminator, InstructionData, ToAccountMetas};
use anchor_spl::token::spl_token::{
    self,
    state::{Account as TokAcc, AccountState, Mint as TokMint},
};
use curve25519_dalek::{edwards::EdwardsPoint, scalar::Scalar};
use solana_program_test::{ProgramTest, ProgramTestContext};
use solana_sdk::{
    account::Account, clock::Clock, hash::hashv, instruction::Instruction, pubkey::Pubkey, signature::Keypair, signer::Signer,
    system_instruction, system_program, transaction::Transaction,
};
#[allow(unused_imports)]
pub use xmr_token_swap::{self as program, StrictTokenSwap, TokenSwap, CLAIM_WINDOW_S as W};

pub const AMOUNT: u64 = 250_000_000; // 250 USDC at 6 decimals
pub const DECIMALS: u8 = 6;
pub const START_TOKENS: u64 = 1_000_000_000;
pub const FUND: u64 = 2_000_000_000;

pub fn scalar(tag: &str) -> Scalar {
    Scalar::from_bytes_mod_order(hashv(&[b"xmr-token-swap-test", tag.as_bytes()]).to_bytes())
}
pub fn point(s: &Scalar) -> [u8; 32] {
    EdwardsPoint::mul_base(s).compress().to_bytes()
}
/// a + L as a 256-bit little-endian integer: the same point, a non-canonical encoding.
pub fn non_canonical(a: &Scalar) -> [u8; 32] {
    let a = a.to_bytes();
    let mut out = [0u8; 32];
    let mut carry = 0u16;
    for i in 0..32 {
        let s = a[i] as u16 + program::ED25519_L[i] as u16 + carry;
        out[i] = s as u8;
        carry = s >> 8;
    }
    assert_eq!(carry, 0);
    assert!(!program::is_canonical_scalar(&out));
    out
}

pub struct Res {
    pub ok: bool,
    pub logs: Vec<String>,
    pub cu: u64,
}

pub async fn now(ctx: &mut ProgramTestContext) -> i64 {
    ctx.banks_client.get_sysvar::<Clock>().await.unwrap().unix_timestamp
}
pub async fn warp_to(ctx: &mut ProgramTestContext, ts: i64) {
    let mut c = ctx.banks_client.get_sysvar::<Clock>().await.unwrap();
    c.unix_timestamp = ts;
    ctx.set_sysvar(&c);
}
pub async fn send(ctx: &mut ProgramTestContext, ix: Instruction, signers: &[&Keypair]) -> Res {
    let bh = ctx.get_new_latest_blockhash().await.unwrap();
    let mut all: Vec<&Keypair> = vec![&ctx.payer];
    all.extend_from_slice(signers);
    let tx = Transaction::new_signed_with_payer(&[ix], Some(&ctx.payer.pubkey()), &all, bh);
    let r = ctx.banks_client.process_transaction_with_metadata(tx).await.unwrap();
    let m = r.metadata.unwrap();
    Res { ok: r.result.is_ok(), logs: m.log_messages, cu: m.compute_units_consumed }
}
pub async fn lamports(ctx: &mut ProgramTestContext, k: &Pubkey) -> u64 {
    ctx.banks_client.get_balance(*k).await.unwrap()
}
pub async fn closed(ctx: &mut ProgramTestContext, k: &Pubkey) -> bool {
    ctx.banks_client.get_account(*k).await.unwrap().is_none()
}
/// Token balance; None when the account does not exist.
pub async fn tok(ctx: &mut ProgramTestContext, k: &Pubkey) -> Option<u64> {
    let a = ctx.banks_client.get_account(*k).await.unwrap()?;
    Some(TokAcc::unpack(&a.data).unwrap().amount)
}

pub async fn put_mint(ctx: &mut ProgramTestContext, key: Pubkey, owner: Pubkey) {
    let mut data = vec![0u8; TokMint::LEN];
    TokMint::pack(TokMint { mint_authority: COption::None, supply: 0, decimals: DECIMALS, is_initialized: true, freeze_authority: COption::None }, &mut data).unwrap();
    ctx.set_account(&key, &Account { lamports: 1_461_600, data, owner, executable: false, rent_epoch: 0 }.into());
}
pub async fn put_token(ctx: &mut ProgramTestContext, key: Pubkey, mint: Pubkey, owner: Pubkey, amount: u64, program_owner: Pubkey) {
    let mut data = vec![0u8; TokAcc::LEN];
    TokAcc::pack(
        TokAcc { mint, owner, amount, delegate: COption::None, state: AccountState::Initialized, is_native: COption::None, delegated_amount: 0, close_authority: COption::None },
        &mut data,
    )
    .unwrap();
    ctx.set_account(&key, &Account { lamports: 2_039_280, data, owner: program_owner, executable: false, rent_epoch: 0 }.into());
}

pub struct Env {
    pub strict: bool,
    pub refunder: Keypair,
    pub claimer: Keypair,
    pub a: Scalar,
    pub b: Scalar,
    pub swap_id: [u8; 32],
    pub swap: Pubkey,
    pub vault: Pubkey,
    pub mint: Pubkey,
    pub ref_tok: Pubkey,
    pub claim_tok: Pubkey,
    pub t0: i64,
    pub t1: i64,
}

pub async fn setup(tag: &str, strict: bool) -> (ProgramTestContext, Env) {
    let mut pt = ProgramTest::new("xmr_token_swap", program::id(), None);
    pt.prefer_bpf(true);
    let mut ctx = pt.start_with_context().await;
    let refunder = Keypair::new();
    let claimer = Keypair::new();
    for k in [&refunder, &claimer] {
        let f = system_instruction::transfer(&ctx.payer.pubkey(), &k.pubkey(), FUND);
        assert!(send(&mut ctx, f, &[]).await.ok);
    }
    let mint = Pubkey::new_unique();
    put_mint(&mut ctx, mint, spl_token::id()).await;
    let ref_tok = Pubkey::new_unique();
    let claim_tok = Pubkey::new_unique();
    put_token(&mut ctx, ref_tok, mint, refunder.pubkey(), START_TOKENS, spl_token::id()).await;
    put_token(&mut ctx, claim_tok, mint, claimer.pubkey(), 0, spl_token::id()).await;
    let t = now(&mut ctx).await;
    let swap_id = hashv(&[b"swap-id", tag.as_bytes()]).to_bytes();
    let seed = if strict { program::STRICT_SEED } else { program::SWAP_SEED };
    let (swap, _) = Pubkey::find_program_address(&[seed, refunder.pubkey().as_ref(), &swap_id], &program::id());
    let (vault, _) = Pubkey::find_program_address(&[program::VAULT_SEED, swap.as_ref()], &program::id());
    let sc = |n: &str| scalar(&format!("{tag}-{n}"));
    let e = Env { strict, refunder, claimer, a: sc("a"), b: sc("b"), swap_id, swap, vault, mint, ref_tok, claim_tok, t0: t + 10_800, t1: t + 18_000 };
    (ctx, e)
}

impl Env {
    pub fn lock_with(&self, claim_point: [u8; 32], refund_point: [u8; 32], amount: u64, t0: i64, t1: i64) -> Instruction {
        let (claimer, swap_id) = (self.claimer.pubkey(), self.swap_id);
        let (accounts, data) = if self.strict {
            (
                program::accounts::LockStrict { refunder: self.refunder.pubkey(), mint: self.mint, refunder_token: self.ref_tok, swap: self.swap, vault: self.vault, token_program: spl_token::id(), system_program: system_program::id() }.to_account_metas(None),
                program::instruction::LockStrict { swap_id, claimer, claim_point, refund_point, amount, t0, t1 }.data(),
            )
        } else {
            (
                program::accounts::Lock { refunder: self.refunder.pubkey(), mint: self.mint, refunder_token: self.ref_tok, swap: self.swap, vault: self.vault, token_program: spl_token::id(), system_program: system_program::id() }.to_account_metas(None),
                program::instruction::Lock { swap_id, claimer, claim_point, refund_point, amount, t0, t1 }.data(),
            )
        };
        Instruction { program_id: program::id(), accounts, data }
    }
    pub fn lock(&self) -> Instruction {
        self.lock_with(point(&self.a), point(&self.b), AMOUNT, self.t0, self.t1)
    }
    pub fn ready_for(&self, signer: Pubkey) -> Instruction {
        let (accounts, data) = if self.strict {
            (program::accounts::SetReadyStrict { refunder: signer, swap: self.swap }.to_account_metas(None), program::instruction::SetReadyStrict {}.data())
        } else {
            (program::accounts::SetReady { refunder: signer, swap: self.swap }.to_account_metas(None), program::instruction::SetReady {}.data())
        };
        Instruction { program_id: program::id(), accounts, data }
    }
    pub fn ready(&self) -> Instruction {
        self.ready_for(self.refunder.pubkey())
    }
    pub fn commit_for(&self, signer: Pubkey) -> Instruction {
        assert!(self.strict);
        Instruction { program_id: program::id(), accounts: program::accounts::ClaimCommitStrict { claimer: signer, swap: self.swap }.to_account_metas(None), data: program::instruction::ClaimCommitStrict {}.data() }
    }
    pub fn commit(&self) -> Instruction {
        self.commit_for(self.claimer.pubkey())
    }
    /// Account order: 0 swap, 1 vault, 2 mint, 3 claimer_token, 4 refunder, 5 token_program.
    pub fn claim_with(&self, secret: [u8; 32]) -> Instruction {
        let (accounts, data) = if self.strict {
            (program::accounts::ClaimStrict { swap: self.swap, vault: self.vault, mint: self.mint, claimer_token: self.claim_tok, refunder: self.refunder.pubkey(), token_program: spl_token::id() }.to_account_metas(None), program::instruction::ClaimStrict { secret }.data())
        } else {
            (program::accounts::Claim { swap: self.swap, vault: self.vault, mint: self.mint, claimer_token: self.claim_tok, refunder: self.refunder.pubkey(), token_program: spl_token::id() }.to_account_metas(None), program::instruction::Claim { secret }.data())
        };
        Instruction { program_id: program::id(), accounts, data }
    }
    pub fn claim(&self) -> Instruction {
        self.claim_with(self.a.to_bytes())
    }
    /// Account order: 0 swap, 1 vault, 2 mint, 3 refunder_token, 4 refunder, 5 token_program.
    pub fn refund_with(&self, secret: [u8; 32]) -> Instruction {
        let (accounts, data) = if self.strict {
            (program::accounts::RefundStrict { swap: self.swap, vault: self.vault, mint: self.mint, refunder_token: self.ref_tok, refunder: self.refunder.pubkey(), token_program: spl_token::id() }.to_account_metas(None), program::instruction::RefundStrict { secret }.data())
        } else {
            (program::accounts::Refund { swap: self.swap, vault: self.vault, mint: self.mint, refunder_token: self.ref_tok, refunder: self.refunder.pubkey(), token_program: spl_token::id() }.to_account_metas(None), program::instruction::Refund { secret }.data())
        };
        Instruction { program_id: program::id(), accounts, data }
    }
    pub fn refund(&self) -> Instruction {
        self.refund_with(self.b.to_bytes())
    }

    pub async fn do_lock(&self, ctx: &mut ProgramTestContext) -> Res {
        send(ctx, self.lock(), &[&self.refunder]).await
    }
    pub async fn do_ready(&self, ctx: &mut ProgramTestContext) -> Res {
        send(ctx, self.ready(), &[&self.refunder]).await
    }
    pub async fn do_commit(&self, ctx: &mut ProgramTestContext) -> Res {
        send(ctx, self.commit(), &[&self.claimer]).await
    }
    /// Puts the escrow in a state where the claim is open: ready (normal), ready + commit (strict).
    pub async fn open_claim(&self, ctx: &mut ProgramTestContext) {
        assert!(self.do_ready(ctx).await.ok, "set_ready");
        if self.strict {
            assert!(self.do_commit(ctx).await.ok, "commit");
        }
    }
    pub async fn committed_at(&self, ctx: &mut ProgramTestContext) -> i64 {
        let a = ctx.banks_client.get_account(self.swap).await.unwrap().unwrap();
        StrictTokenSwap::try_deserialize(&mut a.data.as_slice()).unwrap().claim_committed_at
    }
    pub async fn ready_flag(&self, ctx: &mut ProgramTestContext) -> bool {
        let a = ctx.banks_client.get_account(self.swap).await.unwrap().unwrap();
        if self.strict { StrictTokenSwap::try_deserialize(&mut a.data.as_slice()).unwrap().ready } else { TokenSwap::try_deserialize(&mut a.data.as_slice()).unwrap().ready }
    }
    /// Escrow is untouched: swap and vault exist, the vault still holds `expect`.
    pub async fn assert_intact(&self, ctx: &mut ProgramTestContext, expect: u64, what: &str) {
        assert!(!closed(ctx, &self.swap).await, "{what}: swap closed");
        assert_eq!(tok(ctx, &self.vault).await, Some(expect), "{what}: vault balance");
    }
    /// Fully closed: swap and vault gone and the refunder's SOL is exactly what it started with (all rent came back).
    pub async fn assert_closed_and_rent_back(&self, ctx: &mut ProgramTestContext) {
        assert!(closed(ctx, &self.swap).await, "swap closed");
        assert!(closed(ctx, &self.vault).await, "vault closed");
        assert_eq!(lamports(ctx, &self.refunder.pubkey()).await, FUND, "all rent back to the refunder");
    }
}

pub async fn locked(tag: &str, strict: bool) -> (ProgramTestContext, Env) {
    let (mut ctx, e) = setup(tag, strict).await;
    let r = e.do_lock(&mut ctx).await;
    assert!(r.ok, "lock failed: {:?}", r.logs);
    assert_eq!(tok(&mut ctx, &e.vault).await, Some(AMOUNT));
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS - AMOUNT));
    (ctx, e)
}

/// A third party transfers `amount` real tokens into `to` (the vault).
pub async fn donate(ctx: &mut ProgramTestContext, e: &Env, to: Pubkey, amount: u64) {
    let donor = Keypair::new();
    let src = Pubkey::new_unique();
    put_token(ctx, src, e.mint, donor.pubkey(), amount, spl_token::id()).await;
    let ix = spl_token::instruction::transfer_checked(&spl_token::id(), &src, &e.mint, &to, &donor.pubkey(), &[], amount, DECIMALS).unwrap();
    assert!(send(ctx, ix, &[&donor]).await.ok, "donation transfer");
}

fn b64(s: &str) -> Vec<u8> {
    let t = |c: u8| -> u32 {
        match c {
            b'A'..=b'Z' => (c - b'A') as u32,
            b'a'..=b'z' => (c - b'a') as u32 + 26,
            b'0'..=b'9' => (c - b'0') as u32 + 52,
            b'+' => 62,
            b'/' => 63,
            _ => panic!("bad base64"),
        }
    };
    let (mut out, mut buf, mut bits) = (vec![], 0u32, 0);
    for c in s.bytes().filter(|c| *c != b'=') {
        buf = (buf << 6) | t(c);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    out
}
/// The `secret` field of the first event with discriminator `disc` (events here are swap_id[32] + secret[32]).
pub fn event_secret(logs: &[String], disc: &[u8]) -> Option<[u8; 32]> {
    for l in logs {
        if let Some(d) = l.strip_prefix("Program data: ") {
            let bytes = b64(d);
            if bytes.starts_with(disc) && bytes.len() == 8 + 64 {
                return Some(bytes[40..72].try_into().unwrap());
            }
        }
    }
    None
}
pub fn claimed_disc() -> &'static [u8] {
    program::Claimed::DISCRIMINATOR
}
pub fn refunded_disc() -> &'static [u8] {
    program::Refunded::DISCRIMINATOR
}

// ---------------------------------------------------------------------------------------------------------------------
// Family-generic adversarial scenarios. Each takes `strict` and is called from tests/token_swap.rs and tests/token_strict.rs.
// ---------------------------------------------------------------------------------------------------------------------

pub async fn happy_claim(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-happy" } else { "n-happy" }, strict).await;
    assert!(!e.ready_flag(&mut ctx).await);
    let r = e.do_ready(&mut ctx).await;
    assert!(r.ok);
    if strict {
        assert_eq!(e.committed_at(&mut ctx).await, 0);
        assert!(e.do_commit(&mut ctx).await.ok);
        assert!(e.committed_at(&mut ctx).await > 0);
    }
    let r = send(&mut ctx, e.claim(), &[]).await;
    assert!(r.ok, "{:?}", r.logs);
    println!("CU claim (strict={strict}) = {}", r.cu);
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT), "tokens end in the claimer's account");
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS - AMOUNT));
    e.assert_closed_and_rent_back(&mut ctx).await;
    assert_eq!(event_secret(&r.logs, claimed_disc()), Some(e.a.to_bytes()), "Claimed event carries a");
    // the Monero joint key a+b opens A+B
    assert_eq!(EdwardsPoint::mul_base(&(e.a + e.b)), EdwardsPoint::mul_base(&e.a) + EdwardsPoint::mul_base(&e.b));
}

pub async fn happy_refund(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-happy-r" } else { "n-happy-r" }, strict).await;
    let r = send(&mut ctx, e.refund(), &[]).await;
    assert!(r.ok, "{:?}", r.logs);
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS), "tokens back to the refunder");
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(0));
    e.assert_closed_and_rent_back(&mut ctx).await;
    assert_eq!(event_secret(&r.logs, refunded_disc()), Some(e.b.to_bytes()), "Refunded event carries b");
}

pub async fn bad_secrets(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-secret" } else { "n-secret" }, strict).await;
    e.open_claim(&mut ctx).await;
    let nc = non_canonical(&e.a);
    for (name, s) in [("other", scalar("other").to_bytes()), ("refunder's b", e.b.to_bytes()), ("zero", [0u8; 32]), ("a + L (non-canonical)", nc), ("all ff", [0xffu8; 32])] {
        assert!(!send(&mut ctx, e.claim_with(s), &[]).await.ok, "claim with {name} must fail");
        e.assert_intact(&mut ctx, AMOUNT, name).await;
    }
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);
    // refund side, fresh escrow: wrong, a, zero, b + L
    let (mut ctx, e) = locked(if strict { "s-secret-r" } else { "n-secret-r" }, strict).await;
    let nc = non_canonical(&e.b);
    for (name, s) in [("other", scalar("other").to_bytes()), ("claimer's a", e.a.to_bytes()), ("zero", [0u8; 32]), ("b + L (non-canonical)", nc)] {
        assert!(!send(&mut ctx, e.refund_with(s), &[]).await.ok, "refund with {name} must fail");
        e.assert_intact(&mut ctx, AMOUNT, name).await;
    }
    assert!(send(&mut ctx, e.refund(), &[]).await.ok);
}

pub async fn wrong_destinations(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-dest" } else { "n-dest" }, strict).await;
    e.open_claim(&mut ctx).await;
    let stranger = Keypair::new();
    let stranger_tok = Pubkey::new_unique();
    put_token(&mut ctx, stranger_tok, e.mint, stranger.pubkey(), 0, spl_token::id()).await;
    // claim to a token account owned by someone else, to the refunder's own account, to the vault itself, to a wallet (not a token account)
    for (name, dest) in [("stranger's token account", stranger_tok), ("refunder's token account", e.ref_tok), ("the vault", e.vault), ("a system wallet", e.claimer.pubkey())] {
        let mut ix = e.claim();
        ix.accounts[3].pubkey = dest;
        assert!(!send(&mut ctx, ix, &[]).await.ok, "claim to {name} must fail");
        e.assert_intact(&mut ctx, AMOUNT, name).await;
    }
    // rogue rent destination, rogue swap/vault accounts
    let mut ix = e.claim();
    ix.accounts[4].pubkey = stranger.pubkey();
    assert!(!send(&mut ctx, ix, &[]).await.ok, "rent to a stranger must fail");
    let mut ix = e.claim();
    ix.accounts[1].pubkey = e.claim_tok; // not the vault PDA
    assert!(!send(&mut ctx, ix, &[]).await.ok, "wrong vault must fail");
    e.assert_intact(&mut ctx, AMOUNT, "rogue accounts").await;
    assert_eq!(tok(&mut ctx, &stranger_tok).await, Some(0));
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);

    // refund to an account not owned by the refunder
    let (mut ctx, e) = locked(if strict { "s-dest-r" } else { "n-dest-r" }, strict).await;
    let stranger = Keypair::new();
    let stranger_tok = Pubkey::new_unique();
    put_token(&mut ctx, stranger_tok, e.mint, stranger.pubkey(), 0, spl_token::id()).await;
    for (name, dest) in [("stranger's token account", stranger_tok), ("claimer's token account", e.claim_tok), ("the vault", e.vault)] {
        let mut ix = e.refund();
        ix.accounts[3].pubkey = dest;
        assert!(!send(&mut ctx, ix, &[]).await.ok, "refund to {name} must fail");
        e.assert_intact(&mut ctx, AMOUNT, name).await;
    }
    let mut ix = e.refund();
    ix.accounts[4].pubkey = stranger.pubkey();
    assert!(!send(&mut ctx, ix, &[]).await.ok, "refund rent to a stranger must fail");
    assert_eq!(lamports(&mut ctx, &stranger.pubkey()).await, 0);
    assert!(send(&mut ctx, e.refund(), &[]).await.ok);
}

pub async fn wrong_mint(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-mint" } else { "n-mint" }, strict).await;
    e.open_claim(&mut ctx).await;
    let other_mint = Pubkey::new_unique();
    put_mint(&mut ctx, other_mint, spl_token::id()).await;
    let other_claim_tok = Pubkey::new_unique();
    put_token(&mut ctx, other_claim_tok, other_mint, e.claimer.pubkey(), 0, spl_token::id()).await;
    // claimer_token of the right owner but another mint
    let mut ix = e.claim();
    ix.accounts[3].pubkey = other_claim_tok;
    assert!(!send(&mut ctx, ix, &[]).await.ok, "claimer token of another mint");
    // mint account swapped for another mint (with a matching token account)
    let mut ix = e.claim();
    ix.accounts[2].pubkey = other_mint;
    ix.accounts[3].pubkey = other_claim_tok;
    assert!(!send(&mut ctx, ix, &[]).await.ok, "other mint account must fail has_one");
    e.assert_intact(&mut ctx, AMOUNT, "wrong mint claim").await;
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);

    let (mut ctx, e) = locked(if strict { "s-mint-r" } else { "n-mint-r" }, strict).await;
    let other_mint = Pubkey::new_unique();
    put_mint(&mut ctx, other_mint, spl_token::id()).await;
    let other_ref_tok = Pubkey::new_unique();
    put_token(&mut ctx, other_ref_tok, other_mint, e.refunder.pubkey(), 0, spl_token::id()).await;
    let mut ix = e.refund();
    ix.accounts[3].pubkey = other_ref_tok;
    assert!(!send(&mut ctx, ix, &[]).await.ok);
    let mut ix = e.refund();
    ix.accounts[2].pubkey = other_mint;
    ix.accounts[3].pubkey = other_ref_tok;
    assert!(!send(&mut ctx, ix, &[]).await.ok);
    e.assert_intact(&mut ctx, AMOUNT, "wrong mint refund").await;
    assert!(send(&mut ctx, e.refund(), &[]).await.ok);
}

pub async fn token_2022_refused(strict: bool) {
    let t22 = anchor_spl::token_2022::ID;
    // lock with the Token-2022 program id in the token program slot
    let (mut ctx, e) = setup(if strict { "s-t22" } else { "n-t22" }, strict).await;
    let mut ix = e.lock();
    ix.accounts[5].pubkey = t22;
    assert!(!send(&mut ctx, ix, &[&e.refunder]).await.ok, "lock with token-2022 program id");
    // lock with a Token-2022 mint and token account owned by the Token-2022 program
    let m22 = Pubkey::new_unique();
    put_mint(&mut ctx, m22, t22).await;
    let r22 = Pubkey::new_unique();
    put_token(&mut ctx, r22, m22, e.refunder.pubkey(), START_TOKENS, t22).await;
    let mut e22 = Env { strict, refunder: Keypair::from_bytes(&e.refunder.to_bytes()).unwrap(), claimer: Keypair::from_bytes(&e.claimer.to_bytes()).unwrap(), a: e.a, b: e.b, swap_id: e.swap_id, swap: e.swap, vault: e.vault, mint: m22, ref_tok: r22, claim_tok: e.claim_tok, t0: e.t0, t1: e.t1 };
    let mut ix = e22.lock();
    ix.accounts[5].pubkey = t22;
    assert!(!send(&mut ctx, ix, &[&e22.refunder]).await.ok, "lock of a token-2022 mint with the token-2022 program");
    let ix = e22.lock(); // classic program id, token-2022 accounts
    assert!(!send(&mut ctx, ix, &[&e22.refunder]).await.ok, "lock of a token-2022 mint with the classic program");
    assert!(closed(&mut ctx, &e.swap).await);
    e22.mint = e.mint;
    // a real classic escrow, then claim and refund passing the Token-2022 program instead of classic
    assert!(e.do_lock(&mut ctx).await.ok);
    e.open_claim(&mut ctx).await;
    let mut ix = e.claim();
    ix.accounts[5].pubkey = t22;
    assert!(!send(&mut ctx, ix, &[]).await.ok, "claim with token-2022 program");
    e.assert_intact(&mut ctx, AMOUNT, "claim t22").await;
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);
    let (mut ctx, e) = locked(if strict { "s-t22-r" } else { "n-t22-r" }, strict).await;
    let mut ix = e.refund();
    ix.accounts[5].pubkey = t22;
    assert!(!send(&mut ctx, ix, &[]).await.ok, "refund with token-2022 program");
    e.assert_intact(&mut ctx, AMOUNT, "refund t22").await;
    assert!(send(&mut ctx, e.refund(), &[]).await.ok);
}

pub async fn donation(strict: bool) {
    // claim: a stranger tops the vault up with real tokens and with lamports; the claim pays the whole balance
    let (mut ctx, e) = locked(if strict { "s-donate" } else { "n-donate" }, strict).await;
    let vault_pk = e.vault;
    donate(&mut ctx, &e, vault_pk, 7_777).await;
    donate(&mut ctx, &e, vault_pk, 1).await;
    assert_eq!(tok(&mut ctx, &e.vault).await, Some(AMOUNT + 7_778));
    let sol = system_instruction::transfer(&ctx.payer.pubkey(), &e.vault, 12_345);
    assert!(send(&mut ctx, sol, &[]).await.ok);
    e.open_claim(&mut ctx).await;
    let r = send(&mut ctx, e.claim(), &[]).await;
    assert!(r.ok, "claim with a donated vault must still succeed: {:?}", r.logs);
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT + 7_778), "the whole vault goes to the claimer");
    assert!(closed(&mut ctx, &e.vault).await && closed(&mut ctx, &e.swap).await);
    assert_eq!(lamports(&mut ctx, &e.refunder.pubkey()).await, FUND + 12_345, "rent plus the lamport donation to the refunder");

    // refund: same, the whole vault returns to the refunder
    let (mut ctx, e) = locked(if strict { "s-donate-r" } else { "n-donate-r" }, strict).await;
    let vault_pk = e.vault;
    donate(&mut ctx, &e, vault_pk, 4_242).await;
    let r = send(&mut ctx, e.refund(), &[]).await;
    assert!(r.ok, "refund with a donated vault must still succeed: {:?}", r.logs);
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS + 4_242));
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(0));
    e.assert_closed_and_rent_back(&mut ctx).await;
}

pub async fn replay_and_relock(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-replay" } else { "n-replay" }, strict).await;
    assert!(!e.do_lock(&mut ctx).await.ok, "a second lock on an open escrow must fail");
    e.assert_intact(&mut ctx, AMOUNT, "double lock").await;
    e.open_claim(&mut ctx).await;
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);
    assert!(closed(&mut ctx, &e.swap).await);
    let claimed = tok(&mut ctx, &e.claim_tok).await;
    // after the close nothing can act on the dead escrow
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "second claim");
    assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "refund after claim");
    assert!(!e.do_ready(&mut ctx).await.ok, "ready after close");
    if strict {
        assert!(!e.do_commit(&mut ctx).await.ok, "commit after close");
    }
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, claimed);
    // the same swap_id may be locked again once closed (the PDAs are free again): fresh state, fresh vault
    let r = e.do_lock(&mut ctx).await;
    assert!(r.ok, "re-lock after close: {:?}", r.logs);
    assert_eq!(tok(&mut ctx, &e.vault).await, Some(AMOUNT));
    assert!(!e.ready_flag(&mut ctx).await, "re-locked escrow starts not ready");
    if strict {
        assert_eq!(e.committed_at(&mut ctx).await, 0);
    }
    assert!(send(&mut ctx, e.refund(), &[]).await.ok, "the re-locked escrow refunds normally");
    assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "second refund");
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim after refund");
    e.assert_closed_and_rent_back(&mut ctx).await;
}

pub async fn lock_rejections(strict: bool) {
    let (mut ctx, e) = setup(if strict { "s-badlock" } else { "n-badlock" }, strict).await;
    let (pa, pb) = (point(&e.a), point(&e.b));
    let t = now(&mut ctx).await;
    let mut off_curve = [0u8; 32];
    off_curve[0] = 2; // y = 2 is not on ed25519
    let cases: Vec<(&str, Instruction)> = vec![
        ("off-curve claim point", e.lock_with(off_curve, pb, AMOUNT, e.t0, e.t1)),
        ("off-curve refund point", e.lock_with(pa, off_curve, AMOUNT, e.t0, e.t1)),
        ("identity refund point", e.lock_with(pa, program::ED25519_IDENTITY, AMOUNT, e.t0, e.t1)),
        ("identity claim point", e.lock_with(program::ED25519_IDENTITY, pb, AMOUNT, e.t0, e.t1)),
        ("equal points", e.lock_with(pa, pa, AMOUNT, e.t0, e.t1)),
        ("t0 in the past", e.lock_with(pa, pb, AMOUNT, t - 1, e.t1)),
        ("t0 == now", e.lock_with(pa, pb, AMOUNT, t, e.t1)),
        ("t1 == t0", e.lock_with(pa, pb, AMOUNT, e.t0, e.t0)),
        ("t1 < t0", e.lock_with(pa, pb, AMOUNT, e.t0, e.t0 - 1)),
        ("zero amount", e.lock_with(pa, pb, 0, e.t0, e.t1)),
        ("amount above the balance", e.lock_with(pa, pb, START_TOKENS + 1, e.t0, e.t1)),
    ];
    for (name, ix) in cases {
        assert!(!send(&mut ctx, ix, &[&e.refunder]).await.ok, "lock must refuse: {name}");
        assert!(closed(&mut ctx, &e.swap).await && closed(&mut ctx, &e.vault).await, "{name}: nothing created");
    }
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS));
    // locking from a token account the signer does not own
    let victim = Keypair::new();
    let victim_tok = Pubkey::new_unique();
    put_token(&mut ctx, victim_tok, e.mint, victim.pubkey(), START_TOKENS, spl_token::id()).await;
    let mut ix = e.lock();
    ix.accounts[2].pubkey = victim_tok;
    assert!(!send(&mut ctx, ix, &[&e.refunder]).await.ok, "lock from somebody else's token account");
    assert_eq!(tok(&mut ctx, &victim_tok).await, Some(START_TOKENS));
    // unsigned refunder
    let mut ix = e.lock();
    ix.accounts[0].is_signer = false;
    assert!(!send(&mut ctx, ix, &[]).await.ok, "refunder must sign the lock");
    // one-token amount and boundary timelocks are fine
    let ok = e.lock_with(pa, pb, 1, t + 1, t + 2);
    assert!(send(&mut ctx, ok, &[&e.refunder]).await.ok, "minimal valid lock");
    assert_eq!(tok(&mut ctx, &e.vault).await, Some(1));
}

pub async fn ready_rules(strict: bool) {
    let (mut ctx, e) = locked(if strict { "s-ready" } else { "n-ready" }, strict).await;
    let rogue = Keypair::new();
    assert!(!send(&mut ctx, e.ready_for(rogue.pubkey()), &[&rogue]).await.ok, "set_ready by a stranger");
    assert!(!send(&mut ctx, e.ready_for(e.claimer.pubkey()), &[&e.claimer]).await.ok, "set_ready by the claimer");
    let mut unsigned = e.ready();
    unsigned.accounts[0].is_signer = false;
    assert!(!send(&mut ctx, unsigned, &[]).await.ok, "refunder key must sign");
    assert!(!e.ready_flag(&mut ctx).await);
    assert!(e.do_ready(&mut ctx).await.ok);
    assert!(e.ready_flag(&mut ctx).await);
    assert!(!e.do_ready(&mut ctx).await.ok, "double set_ready");
    // not at or after t0
    let (mut ctx, e) = locked(if strict { "s-ready-t0" } else { "n-ready-t0" }, strict).await;
    warp_to(&mut ctx, e.t0 - 1).await;
    // a valid call at t0 - 1 is the last one (state check only; do not keep it)
    warp_to(&mut ctx, e.t0).await;
    assert!(!e.do_ready(&mut ctx).await.ok, "set_ready at t0");
    warp_to(&mut ctx, e.t0 + 500).await;
    assert!(!e.do_ready(&mut ctx).await.ok, "set_ready after t0");
    let (mut ctx, e) = locked(if strict { "s-ready-last" } else { "n-ready-last" }, strict).await;
    warp_to(&mut ctx, e.t0 - 1).await;
    assert!(e.do_ready(&mut ctx).await.ok, "set_ready at t0 - 1");
}
