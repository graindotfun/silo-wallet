//! Bank tests for the token escrow, NORMAL family (lock / set_ready / claim / refund), against the SBF binary:
//!   BPF_OUT_DIR=$W/sbf cargo test --test token_swap -- --nocapture
//! Windows (from the header of src/lib.rs):
//!   now < t0, !ready : refund only      now < t0, ready : claim only
//!   t0 <= now < t1   : claim only       t1 <= now       : refund only
mod common;
use common::*;
use solana_sdk::signer::Signer;

#[tokio::test] async fn happy_path_claim_moves_tokens_closes_everything() { happy_claim(false).await }
#[tokio::test] async fn happy_path_refund_returns_tokens_and_reveals_b() { happy_refund(false).await }
#[tokio::test] async fn wrong_zero_noncanonical_secrets_refused() { bad_secrets(false).await }
#[tokio::test] async fn wrong_destination_accounts_refused() { wrong_destinations(false).await }
#[tokio::test] async fn wrong_mint_refused() { wrong_mint(false).await }
#[tokio::test] async fn token_2022_program_refused() { token_2022_refused(false).await }
#[tokio::test] async fn donation_into_vault_goes_along_with_claim_and_refund() { donation(false).await }
#[tokio::test] async fn replay_after_close_and_relock() { replay_and_relock(false).await }
#[tokio::test] async fn lock_rejects_bad_points_timelocks_amounts() { lock_rejections(false).await }
#[tokio::test] async fn set_ready_rules() { ready_rules(false).await }

/// One row of the state table: (ready, absolute timestamp offset from t0 given as a closure result, claim allowed, refund allowed).
/// Each row runs on a fresh escrow: first the closed operation must fail and leave the vault intact, then the open one succeeds.
async fn window(tag: &str, ready: bool, ts: impl Fn(&Env) -> i64, claim_ok: bool, refund_ok: bool) {
    assert!(claim_ok ^ refund_ok);
    let (mut ctx, e) = locked(tag, false).await;
    if ready {
        assert!(e.do_ready(&mut ctx).await.ok);
    }
    let t = ts(&e);
    warp_to(&mut ctx, t).await;
    let (closed_op, open_op) = if claim_ok { (e.refund(), e.claim()) } else { (e.claim(), e.refund()) };
    assert!(!send(&mut ctx, closed_op, &[]).await.ok, "{tag}: the closed operation must fail at {t}");
    e.assert_intact(&mut ctx, AMOUNT, tag).await;
    assert!(send(&mut ctx, open_op, &[]).await.ok, "{tag}: the open operation must succeed at {t}");
    e.assert_closed_and_rent_back(&mut ctx).await;
    if claim_ok {
        assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT));
    } else {
        assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS));
    }
}

#[tokio::test] async fn not_ready_before_t0_refund_only() { window("nr-lock-time", false, |e| e.t0 - 10_000, false, true).await; window("nr-t0m1", false, |e| e.t0 - 1, false, true).await }
#[tokio::test] async fn ready_before_t0_claim_only() { window("r-early", true, |e| e.t0 - 5_000, true, false).await; window("r-t0m1", true, |e| e.t0 - 1, true, false).await }
#[tokio::test] async fn t0_to_t1_claim_only_ready_or_not() {
    for (i, ready) in [false, true].into_iter().enumerate() {
        window(&format!("mid-t0-{i}"), ready, |e| e.t0, true, false).await;
        window(&format!("mid-t0p1-{i}"), ready, |e| e.t0 + 1, true, false).await;
        window(&format!("mid-t1m1-{i}"), ready, |e| e.t1 - 1, true, false).await;
    }
}
#[tokio::test] async fn from_t1_refund_only_ready_or_not() {
    for (i, ready) in [false, true].into_iter().enumerate() {
        window(&format!("late-t1-{i}"), ready, |e| e.t1, false, true).await;
        window(&format!("late-t1p1-{i}"), ready, |e| e.t1 + 1, false, true).await;
        window(&format!("late-day-{i}"), ready, |e| e.t1 + 86_400, false, true).await;
    }
}

#[tokio::test]
async fn claim_and_refund_third_party_can_submit() {
    // the secret is the authorisation: the fee payer (a third party) is neither claimer nor refunder
    let (mut ctx, e) = locked("third-party", false).await;
    assert!(e.do_ready(&mut ctx).await.ok);
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT));
}

#[tokio::test]
async fn strict_instructions_cannot_open_a_normal_escrow_and_vice_versa() {
    use anchor_lang::{InstructionData, ToAccountMetas};
    use solana_sdk::instruction::Instruction;
    let (mut ctx, e) = locked("mix", false).await;
    warp_to(&mut ctx, e.t0 + 10).await;
    let strict_claim = Instruction {
        program_id: program::id(),
        accounts: program::accounts::ClaimStrict { swap: e.swap, vault: e.vault, mint: e.mint, claimer_token: e.claim_tok, refunder: e.refunder.pubkey(), token_program: anchor_spl::token::spl_token::id() }.to_account_metas(None),
        data: program::instruction::ClaimStrict { secret: e.a.to_bytes() }.data(),
    };
    let strict_refund = Instruction {
        program_id: program::id(),
        accounts: program::accounts::RefundStrict { swap: e.swap, vault: e.vault, mint: e.mint, refunder_token: e.ref_tok, refunder: e.refunder.pubkey(), token_program: anchor_spl::token::spl_token::id() }.to_account_metas(None),
        data: program::instruction::RefundStrict { secret: e.b.to_bytes() }.data(),
    };
    assert!(!send(&mut ctx, strict_claim, &[]).await.ok);
    assert!(!send(&mut ctx, strict_refund, &[]).await.ok);
    e.assert_intact(&mut ctx, AMOUNT, "mix").await;
}

#[test]
fn windows_are_disjoint_exhaustively() {
    let (t0, t1) = (100, 200);
    for ready in [false, true] {
        for now in 0..300 {
            let c = program::claim_open(ready, now, t0, t1);
            let r = program::refund_open(ready, now, t0, t1);
            assert!(c ^ r, "now={now} ready={ready} claim={c} refund={r}");
        }
    }
}

#[test]
fn opens_matches_dalek_off_chain() {
    let a = scalar("dalek");
    assert!(program::opens(&a.to_bytes(), &point(&a)));
    assert!(!program::opens(&a.to_bytes(), &point(&scalar("other"))));
}
