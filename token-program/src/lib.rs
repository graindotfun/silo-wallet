//! XMR <-> SPL token (USDC) atomic swap escrow. Devnet / local validator only, NOT AUDITED, NOT DEPLOYED ON MAINNET.
//!
//! This is the token twin of `prototypes/xmr-sol-atomic-swap/program` (program 7nu5ZG..., which escrows lamports).
//! The protocol is unchanged; only the escrowed value changes from lamports to the balance of a vault token account
//! that the swap PDA owns. See that program's header for the full reasoning; in short:
//!
//! * `refunder` ("Bob") holds the token and wants XMR. He locks the token here first.
//! * `claimer` ("Alice") holds XMR and wants the token. She locks XMR to the Monero address whose spend key is A + B.
//! * claim reveals a (A = a*G) and so hands Bob the missing half of the Monero key; refund reveals b and hands it to Alice.
//!
//! Normal family (user is Alice, e.g. XMR -> USDC with the maker as Bob):
//!   now < t0, !ready : refund only          (Bob aborts, Alice recovers XMR with b)
//!   now < t0,  ready : claim only
//!   t0 <= now < t1   : claim only           (Bob vanished; Alice claims)
//!   t1 <= now        : refund only          (Alice vanished; Bob refunds)
//! Strict family, protocol v2 (user is Bob, e.g. USDC -> XMR with the maker as Alice):
//!   claim  : ready && committed != 0 && now <  committed + W
//!   refund : !ready || (now >= t1 && (committed == 0 || now >= committed + W))
//!   `claim_commit_strict` (claimer-signed, no secret) must land while ready and before t1.
//!
//! Token rules (defaults chosen 23 Nov 2026):
//! * Classic SPL Token program only (USDC and USDT are classic). Token-2022 is refused, so no transfer fee or transfer
//!   hook can change what arrives.
//! * claim and refund move the vault's WHOLE balance, not `amount`, so a stranger's donation into the vault can never
//!   leave a remainder that blocks closing (a denial of service on the claim); the donation simply goes along.
//! * Funds only ever move to a token account owned by the recorded claimer (claim) or refunder (refund), of the
//!   recorded mint. Rent of the swap and vault accounts always returns to the refunder, who paid it.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked};
use solana_curve25519::edwards::{multiply_edwards, validate_edwards, PodEdwardsPoint};
use solana_curve25519::scalar::PodScalar;

declare_id!("BorAt2nW3XPTqjEuNwM8hUEZNNKhM9zYJiNkSk2spcih");

pub const ED25519_BASEPOINT: [u8; 32] = [
    0x58, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66,
    0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66,
    0x66, 0x66,
];
pub const ED25519_IDENTITY: [u8; 32] = {
    let mut b = [0u8; 32];
    b[0] = 1;
    b
};
pub const ED25519_L: [u8; 32] = [
    0xed, 0xd3, 0xf5, 0x5c, 0x1a, 0x63, 0x12, 0x58, 0xd6, 0x9c, 0xf7, 0xa2, 0xde, 0xf9, 0xde,
    0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x10,
];

pub const SWAP_SEED: &[u8] = b"tswap";
pub const STRICT_SEED: &[u8] = b"tswap-strict";
pub const VAULT_SEED: &[u8] = b"vault";
/// How long the secret-carrying strict claim may land after the commit, and how long the refund stays closed behind it.
pub const CLAIM_WINDOW_S: i64 = 3600;

#[program]
pub mod xmr_token_swap {
    use super::*;

    #[allow(clippy::too_many_arguments)]
    pub fn lock(ctx: Context<Lock>, swap_id: [u8; 32], claimer: Pubkey, claim_point: [u8; 32], refund_point: [u8; 32], amount: u64, t0: i64, t1: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        check_lock(now, amount, t0, t1, &claim_point, &refund_point)?;
        let mint = ctx.accounts.mint.key();
        let s = &mut ctx.accounts.swap;
        s.refunder = ctx.accounts.refunder.key();
        s.claimer = claimer;
        s.claim_point = claim_point;
        s.refund_point = refund_point;
        s.amount = amount;
        s.t0 = t0;
        s.t1 = t1;
        s.ready = false;
        s.swap_id = swap_id;
        s.bump = ctx.bumps.swap;
        s.mint = mint;
        s.vault_bump = ctx.bumps.vault;
        deposit(&ctx.accounts.token_program, &ctx.accounts.refunder_token, &ctx.accounts.mint, &ctx.accounts.vault, &ctx.accounts.refunder, amount)?;
        emit!(Locked { swap_id, claimer, mint, amount, t0, t1 });
        Ok(())
    }

    pub fn set_ready(ctx: Context<SetReady>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &mut ctx.accounts.swap;
        require!(!s.ready, SwapError::AlreadyReady);
        require!(now < s.t0, SwapError::WrongWindow);
        s.ready = true;
        emit!(Ready { swap_id: s.swap_id });
        Ok(())
    }

    /// Anyone may submit; the secret is the authorisation and the tokens can only reach the claimer's account.
    pub fn claim(ctx: Context<Claim>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &ctx.accounts.swap;
        require!(claim_open(s.ready, now, s.t0, s.t1), SwapError::WrongWindow);
        require!(opens(&secret, &s.claim_point), SwapError::BadSecret);
        let seeds: &[&[u8]] = &[SWAP_SEED, s.refunder.as_ref(), s.swap_id.as_ref(), &[s.bump]];
        let swap_id = s.swap_id;
        payout_and_close(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.mint, &ctx.accounts.claimer_token, &ctx.accounts.refunder, &ctx.accounts.swap.to_account_info(), seeds)?;
        emit!(Claimed { swap_id, secret });
        Ok(())
    }

    /// The whole vault returns to the refunder. Anyone may submit; the secret is the authorisation.
    pub fn refund(ctx: Context<Refund>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &ctx.accounts.swap;
        require!(refund_open(s.ready, now, s.t0, s.t1), SwapError::WrongWindow);
        require!(opens(&secret, &s.refund_point), SwapError::BadSecret);
        let seeds: &[&[u8]] = &[SWAP_SEED, s.refunder.as_ref(), s.swap_id.as_ref(), &[s.bump]];
        let swap_id = s.swap_id;
        payout_and_close(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.mint, &ctx.accounts.refunder_token, &ctx.accounts.refunder, &ctx.accounts.swap.to_account_info(), seeds)?;
        emit!(Refunded { swap_id, secret });
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn lock_strict(ctx: Context<LockStrict>, swap_id: [u8; 32], claimer: Pubkey, claim_point: [u8; 32], refund_point: [u8; 32], amount: u64, t0: i64, t1: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        check_lock(now, amount, t0, t1, &claim_point, &refund_point)?;
        let mint = ctx.accounts.mint.key();
        let s = &mut ctx.accounts.swap;
        s.refunder = ctx.accounts.refunder.key();
        s.claimer = claimer;
        s.claim_point = claim_point;
        s.refund_point = refund_point;
        s.amount = amount;
        s.t0 = t0;
        s.t1 = t1;
        s.ready = false;
        s.swap_id = swap_id;
        s.bump = ctx.bumps.swap;
        s.mint = mint;
        s.vault_bump = ctx.bumps.vault;
        s.claim_committed_at = 0;
        deposit(&ctx.accounts.token_program, &ctx.accounts.refunder_token, &ctx.accounts.mint, &ctx.accounts.vault, &ctx.accounts.refunder, amount)?;
        emit!(Locked { swap_id, claimer, mint, amount, t0, t1 });
        Ok(())
    }

    pub fn set_ready_strict(ctx: Context<SetReadyStrict>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &mut ctx.accounts.swap;
        require!(!s.ready, SwapError::AlreadyReady);
        require!(now < s.t0, SwapError::WrongWindow);
        s.ready = true;
        emit!(Ready { swap_id: s.swap_id });
        Ok(())
    }

    pub fn claim_commit_strict(ctx: Context<ClaimCommitStrict>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &mut ctx.accounts.swap;
        require!(s.ready && now < s.t1 && s.claim_committed_at == 0, SwapError::WrongWindow);
        s.claim_committed_at = now;
        emit!(ClaimCommitted { swap_id: s.swap_id, committed_at: now });
        Ok(())
    }

    pub fn claim_strict(ctx: Context<ClaimStrict>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &ctx.accounts.swap;
        require!(strict_claim_open(s.ready, s.claim_committed_at, now), SwapError::WrongWindow);
        require!(opens(&secret, &s.claim_point), SwapError::BadSecret);
        let seeds: &[&[u8]] = &[STRICT_SEED, s.refunder.as_ref(), s.swap_id.as_ref(), &[s.bump]];
        let swap_id = s.swap_id;
        payout_and_close(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.mint, &ctx.accounts.claimer_token, &ctx.accounts.refunder, &ctx.accounts.swap.to_account_info(), seeds)?;
        emit!(Claimed { swap_id, secret });
        Ok(())
    }

    pub fn refund_strict(ctx: Context<RefundStrict>, secret: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &ctx.accounts.swap;
        require!(strict_refund_open(s.ready, s.claim_committed_at, now, s.t1), SwapError::WrongWindow);
        require!(opens(&secret, &s.refund_point), SwapError::BadSecret);
        let seeds: &[&[u8]] = &[STRICT_SEED, s.refunder.as_ref(), s.swap_id.as_ref(), &[s.bump]];
        let swap_id = s.swap_id;
        payout_and_close(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.mint, &ctx.accounts.refunder_token, &ctx.accounts.refunder, &ctx.accounts.swap.to_account_info(), seeds)?;
        emit!(Refunded { swap_id, secret });
        Ok(())
    }
}

fn deposit<'info>(tp: &Program<'info, Token>, from: &Account<'info, TokenAccount>, mint: &Account<'info, Mint>, vault: &Account<'info, TokenAccount>, authority: &Signer<'info>, amount: u64) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(tp.to_account_info(), TransferChecked { from: from.to_account_info(), mint: mint.to_account_info(), to: vault.to_account_info(), authority: authority.to_account_info() }),
        amount,
        mint.decimals,
    )
}

/// Moves the vault's whole balance to `to`, closes the vault (its rent to the refunder). The swap account itself is
/// closed by the `close = refunder` constraint after the instruction.
fn payout_and_close<'info>(tp: &Program<'info, Token>, vault: &Account<'info, TokenAccount>, mint: &Account<'info, Mint>, to: &Account<'info, TokenAccount>, refunder: &UncheckedAccount<'info>, swap: &AccountInfo<'info>, seeds: &[&[u8]]) -> Result<()> {
    let signer = &[seeds];
    let all = vault.amount;
    if all > 0 {
        token::transfer_checked(
            CpiContext::new_with_signer(tp.to_account_info(), TransferChecked { from: vault.to_account_info(), mint: mint.to_account_info(), to: to.to_account_info(), authority: swap.clone() }, signer),
            all,
            mint.decimals,
        )?;
    }
    token::close_account(CpiContext::new_with_signer(tp.to_account_info(), CloseAccount { account: vault.to_account_info(), destination: refunder.to_account_info(), authority: swap.clone() }, signer))
}

fn check_lock(now: i64, amount: u64, t0: i64, t1: i64, claim_point: &[u8; 32], refund_point: &[u8; 32]) -> Result<()> {
    require!(amount > 0, SwapError::ZeroAmount);
    require!(t0 > now, SwapError::BadTimelocks);
    require!(t1 > t0, SwapError::BadTimelocks);
    require!(claim_point != refund_point, SwapError::BadPoint);
    for p in [claim_point, refund_point] {
        require!(*p != ED25519_IDENTITY, SwapError::BadPoint);
        require!(validate_edwards(&PodEdwardsPoint(*p)), SwapError::BadPoint);
    }
    Ok(())
}

pub fn strict_claim_open(ready: bool, committed_at: i64, now: i64) -> bool {
    ready && committed_at != 0 && now < committed_at.saturating_add(CLAIM_WINDOW_S)
}
pub fn strict_refund_open(ready: bool, committed_at: i64, now: i64, t1: i64) -> bool {
    !ready || (now >= t1 && (committed_at == 0 || now >= committed_at.saturating_add(CLAIM_WINDOW_S)))
}
pub fn claim_open(ready: bool, now: i64, t0: i64, t1: i64) -> bool {
    now < t1 && (ready || now >= t0)
}
pub fn refund_open(ready: bool, now: i64, t0: i64, t1: i64) -> bool {
    (!ready && now < t0) || now >= t1
}

pub fn opens(s: &[u8; 32], point: &[u8; 32]) -> bool {
    if !is_canonical_scalar(s) || s.iter().all(|b| *b == 0) {
        return false;
    }
    match multiply_edwards(&PodScalar(*s), &PodEdwardsPoint(ED25519_BASEPOINT)) {
        Some(p) => p.0 == *point,
        None => false,
    }
}
pub fn is_canonical_scalar(s: &[u8; 32]) -> bool {
    for i in (0..32).rev() {
        if s[i] < ED25519_L[i] {
            return true;
        }
        if s[i] > ED25519_L[i] {
            return false;
        }
    }
    false
}

// ---------- accounts: normal family ----------
#[derive(Accounts)]
#[instruction(swap_id: [u8; 32])]
pub struct Lock<'info> {
    #[account(mut)]
    pub refunder: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = refunder)]
    pub refunder_token: Account<'info, TokenAccount>,
    #[account(init, payer = refunder, space = 8 + TokenSwap::LEN, seeds = [SWAP_SEED, refunder.key().as_ref(), swap_id.as_ref()], bump)]
    pub swap: Account<'info, TokenSwap>,
    #[account(init, payer = refunder, seeds = [VAULT_SEED, swap.key().as_ref()], bump, token::mint = mint, token::authority = swap)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetReady<'info> {
    pub refunder: Signer<'info>,
    #[account(mut, has_one = refunder, seeds = [SWAP_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, TokenSwap>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut, has_one = refunder, has_one = mint, close = refunder, seeds = [SWAP_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, TokenSwap>,
    #[account(mut, seeds = [VAULT_SEED, swap.key().as_ref()], bump = swap.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, constraint = claimer_token.owner == swap.claimer @ SwapError::WrongDestination)]
    pub claimer_token: Account<'info, TokenAccount>,
    /// CHECK: rent destination only; must equal swap.refunder (has_one).
    #[account(mut)]
    pub refunder: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut, has_one = refunder, has_one = mint, close = refunder, seeds = [SWAP_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, TokenSwap>,
    #[account(mut, seeds = [VAULT_SEED, swap.key().as_ref()], bump = swap.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, constraint = refunder_token.owner == swap.refunder @ SwapError::WrongDestination)]
    pub refunder_token: Account<'info, TokenAccount>,
    /// CHECK: rent destination only; must equal swap.refunder (has_one). Not a signer: the secret is the authorisation.
    #[account(mut)]
    pub refunder: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

// ---------- accounts: strict family ----------
#[derive(Accounts)]
#[instruction(swap_id: [u8; 32])]
pub struct LockStrict<'info> {
    #[account(mut)]
    pub refunder: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = refunder)]
    pub refunder_token: Account<'info, TokenAccount>,
    #[account(init, payer = refunder, space = 8 + StrictTokenSwap::LEN, seeds = [STRICT_SEED, refunder.key().as_ref(), swap_id.as_ref()], bump)]
    pub swap: Account<'info, StrictTokenSwap>,
    #[account(init, payer = refunder, seeds = [VAULT_SEED, swap.key().as_ref()], bump, token::mint = mint, token::authority = swap)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetReadyStrict<'info> {
    pub refunder: Signer<'info>,
    #[account(mut, has_one = refunder, seeds = [STRICT_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, StrictTokenSwap>,
}

#[derive(Accounts)]
pub struct ClaimCommitStrict<'info> {
    pub claimer: Signer<'info>,
    #[account(mut, has_one = claimer, seeds = [STRICT_SEED, swap.refunder.as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, StrictTokenSwap>,
}

#[derive(Accounts)]
pub struct ClaimStrict<'info> {
    #[account(mut, has_one = refunder, has_one = mint, close = refunder, seeds = [STRICT_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, StrictTokenSwap>,
    #[account(mut, seeds = [VAULT_SEED, swap.key().as_ref()], bump = swap.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, constraint = claimer_token.owner == swap.claimer @ SwapError::WrongDestination)]
    pub claimer_token: Account<'info, TokenAccount>,
    /// CHECK: rent destination only; must equal swap.refunder (has_one).
    #[account(mut)]
    pub refunder: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RefundStrict<'info> {
    #[account(mut, has_one = refunder, has_one = mint, close = refunder, seeds = [STRICT_SEED, refunder.key().as_ref(), swap.swap_id.as_ref()], bump = swap.bump)]
    pub swap: Account<'info, StrictTokenSwap>,
    #[account(mut, seeds = [VAULT_SEED, swap.key().as_ref()], bump = swap.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, constraint = refunder_token.owner == swap.refunder @ SwapError::WrongDestination)]
    pub refunder_token: Account<'info, TokenAccount>,
    /// CHECK: rent destination only; must equal swap.refunder (has_one).
    #[account(mut)]
    pub refunder: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

// ---------- state ----------
#[account]
pub struct TokenSwap {
    pub refunder: Pubkey,
    pub claimer: Pubkey,
    pub claim_point: [u8; 32],
    pub refund_point: [u8; 32],
    pub amount: u64,
    pub t0: i64,
    pub t1: i64,
    pub ready: bool,
    pub swap_id: [u8; 32],
    pub bump: u8,
    pub mint: Pubkey,
    pub vault_bump: u8,
}
impl TokenSwap {
    pub const LEN: usize = 32 + 32 + 32 + 32 + 8 + 8 + 8 + 1 + 32 + 1 + 32 + 1;
}

/// The fields of `TokenSwap` plus the v2 commit time; its own discriminator and seed.
#[account]
pub struct StrictTokenSwap {
    pub refunder: Pubkey,
    pub claimer: Pubkey,
    pub claim_point: [u8; 32],
    pub refund_point: [u8; 32],
    pub amount: u64,
    pub t0: i64,
    pub t1: i64,
    pub ready: bool,
    pub swap_id: [u8; 32],
    pub bump: u8,
    pub mint: Pubkey,
    pub vault_bump: u8,
    pub claim_committed_at: i64,
}
impl StrictTokenSwap {
    pub const LEN: usize = TokenSwap::LEN + 8;
}

#[event]
pub struct Locked {
    pub swap_id: [u8; 32],
    pub claimer: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub t0: i64,
    pub t1: i64,
}
#[event]
pub struct Ready {
    pub swap_id: [u8; 32],
}
#[event]
pub struct Claimed {
    pub swap_id: [u8; 32],
    pub secret: [u8; 32],
}
#[event]
pub struct Refunded {
    pub swap_id: [u8; 32],
    pub secret: [u8; 32],
}
#[event]
pub struct ClaimCommitted {
    pub swap_id: [u8; 32],
    pub committed_at: i64,
}

#[error_code]
pub enum SwapError {
    #[msg("amount must be positive")]
    ZeroAmount,
    #[msg("timelocks must satisfy now < t0 < t1")]
    BadTimelocks,
    #[msg("point is invalid, identity, or claim == refund")]
    BadPoint,
    #[msg("swap is already ready")]
    AlreadyReady,
    #[msg("action not allowed in the current time window")]
    WrongWindow,
    #[msg("secret does not open the committed point")]
    BadSecret,
    #[msg("destination token account is not owned by the recorded party")]
    WrongDestination,
}
