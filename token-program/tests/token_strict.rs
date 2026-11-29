//! Bank tests for the token escrow, STRICT family, protocol v2 (two-step claim), against the SBF binary:
//!   BPF_OUT_DIR=$W/sbf cargo test --test token_strict -- --nocapture
//! Windows (W = CLAIM_WINDOW_S = 3600, c = claim_committed_at):
//!   !ready                     : refund only, any time
//!   ready, no commit, now < t1 : nobody (the claimer may commit; no claim, no refund)
//!   ready, no commit, now >= t1: refund only
//!   ready, commit c            : claim on [c, c+W), refund from max(t1, c+W)
mod common;
use common::*;
use solana_sdk::{signature::Keypair, signer::Signer};

#[tokio::test] async fn happy_path_ready_commit_claim_moves_tokens_closes_everything() { happy_claim(true).await }
#[tokio::test] async fn happy_path_refund_returns_tokens_and_reveals_b() { happy_refund(true).await }
#[tokio::test] async fn wrong_zero_noncanonical_secrets_refused() { bad_secrets(true).await }
#[tokio::test] async fn wrong_destination_accounts_refused() { wrong_destinations(true).await }
#[tokio::test] async fn wrong_mint_refused() { wrong_mint(true).await }
#[tokio::test] async fn token_2022_program_refused() { token_2022_refused(true).await }
#[tokio::test] async fn donation_into_vault_goes_along_with_claim_and_refund() { donation(true).await }
#[tokio::test] async fn replay_after_close_and_relock() { replay_and_relock(true).await }
#[tokio::test] async fn lock_rejects_bad_points_timelocks_amounts() { lock_rejections(true).await }
#[tokio::test] async fn set_ready_rules() { ready_rules(true).await }

#[tokio::test]
async fn not_ready_refund_any_time_claim_and_commit_never() {
    for (i, f) in [(|e: &Env| e.t0 - 60), (|e: &Env| e.t0), (|e: &Env| e.t0 + 1), (|e: &Env| e.t1 - 1), (|e: &Env| e.t1), (|e: &Env| e.t1 + 86_400)].into_iter().enumerate() {
        let (mut ctx, e) = locked(&format!("nr-{i}"), true).await;
        let ts = f(&e);
        warp_to(&mut ctx, ts).await;
        assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim without ready at {ts}");
        assert!(!e.do_commit(&mut ctx).await.ok, "commit without ready at {ts}");
        e.assert_intact(&mut ctx, AMOUNT, "not ready").await;
        assert!(send(&mut ctx, e.refund(), &[]).await.ok, "refund without ready at {ts}");
        e.assert_closed_and_rent_back(&mut ctx).await;
        assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS));
    }
}

#[tokio::test]
async fn ready_without_commit_nobody_until_t1_then_refund_only() {
    let (mut ctx, e) = locked("ready-nocommit", true).await;
    assert!(e.do_ready(&mut ctx).await.ok);
    for ts in [e.t0 - 60, e.t0 + 1, (e.t0 + e.t1) / 2, e.t1 - 1] {
        warp_to(&mut ctx, ts).await;
        assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim without a commit at {ts}");
        assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "refund after ready before t1 at {ts}");
        e.assert_intact(&mut ctx, AMOUNT, "ready, no commit").await;
    }
    warp_to(&mut ctx, e.t1).await;
    assert!(!e.do_commit(&mut ctx).await.ok, "no commit from t1");
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "no claim from t1 without a commit");
    assert!(send(&mut ctx, e.refund(), &[]).await.ok, "refund from t1 when nothing was committed");
    e.assert_closed_and_rent_back(&mut ctx).await;
}

#[tokio::test]
async fn commit_only_by_the_claimer_once_ready_and_before_t1() {
    let (mut ctx, e) = locked("commit-rules", true).await;
    assert!(!e.do_commit(&mut ctx).await.ok, "not before ready");
    assert!(e.do_ready(&mut ctx).await.ok);
    assert!(!send(&mut ctx, e.commit_for(e.refunder.pubkey()), &[&e.refunder]).await.ok, "the refunder cannot commit");
    let rogue = Keypair::new();
    assert!(!send(&mut ctx, e.commit_for(rogue.pubkey()), &[&rogue]).await.ok, "a stranger cannot commit");
    let mut unsigned = e.commit();
    unsigned.accounts[0].is_signer = false;
    assert!(!send(&mut ctx, unsigned, &[]).await.ok, "the claimer's key must sign");
    assert_eq!(e.committed_at(&mut ctx).await, 0);
    warp_to(&mut ctx, e.t1 - 1).await;
    assert!(e.do_commit(&mut ctx).await.ok, "t1 - 1 is the last commit");
    let c = e.committed_at(&mut ctx).await;
    assert_eq!(c, e.t1 - 1);
    warp_to(&mut ctx, e.t1 - 1 + 5).await;
    assert!(!e.do_commit(&mut ctx).await.ok, "second commit refused");
    assert_eq!(e.committed_at(&mut ctx).await, c, "a second commit never changes the first");
    let (mut ctx2, e2) = locked("late-commit", true).await;
    assert!(e2.do_ready(&mut ctx2).await.ok);
    warp_to(&mut ctx2, e2.t1).await;
    assert!(!e2.do_commit(&mut ctx2).await.ok, "late commit refused");
}

#[tokio::test]
async fn claim_window_is_exactly_c_to_c_plus_w_and_refund_waits_behind_it() {
    for (name, dt, claim_ok) in [("at-c", 0, true), ("c-plus-w-minus-1", W - 1, true), ("at-c-plus-w", W, false), ("after-window", W + 600, false)] {
        let (mut ctx, e) = locked(&format!("win-{name}"), true).await;
        assert!(e.do_ready(&mut ctx).await.ok);
        warp_to(&mut ctx, e.t0 + 100).await;
        assert!(e.do_commit(&mut ctx).await.ok);
        let c = e.committed_at(&mut ctx).await;
        warp_to(&mut ctx, c + dt).await;
        // refund is closed through the whole window and before t1
        let refund_ok = c + dt >= c + W && c + dt >= e.t1;
        if claim_ok {
            assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "refund closed at c+{dt}");
            e.assert_intact(&mut ctx, AMOUNT, name).await;
            assert!(send(&mut ctx, e.claim(), &[]).await.ok, "claim at c+{dt}");
            assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT));
        } else {
            assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim closed at c+{dt}");
            e.assert_intact(&mut ctx, AMOUNT, name).await;
            assert_eq!(send(&mut ctx, e.refund(), &[]).await.ok, refund_ok, "refund at c+{dt}");
        }
    }
}

#[tokio::test]
async fn commit_before_t1_keeps_claim_open_past_t1_and_refund_shut_until_c_plus_w() {
    let (mut ctx, e) = locked("late-window", true).await;
    assert!(e.do_ready(&mut ctx).await.ok);
    warp_to(&mut ctx, e.t1 - 1).await;
    assert!(e.do_commit(&mut ctx).await.ok);
    let c = e.t1 - 1;
    for ts in [e.t1, e.t1 + 1, c + W - 1] {
        warp_to(&mut ctx, ts).await;
        assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "refund closed at {ts} (inside the window)");
    }
    assert!(send(&mut ctx, e.claim(), &[]).await.ok, "claim inside the window after t1");
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT));
    // other branch: nobody claims; the refund opens at max(t1, c + W) = c + W
    let (mut ctx, e) = locked("late-window-refund", true).await;
    assert!(e.do_ready(&mut ctx).await.ok);
    warp_to(&mut ctx, e.t1 - 1).await;
    assert!(e.do_commit(&mut ctx).await.ok);
    warp_to(&mut ctx, e.t1 - 1 + W).await;
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim closed at c + W");
    assert!(send(&mut ctx, e.refund(), &[]).await.ok, "refund at c + W");
    e.assert_closed_and_rent_back(&mut ctx).await;
    assert_eq!(tok(&mut ctx, &e.ref_tok).await, Some(START_TOKENS));
}

#[tokio::test]
async fn early_commit_refund_waits_for_t1_even_after_the_window() {
    // commit right after t0 opens; the window ends long before t1; the refund still waits for t1
    let (mut ctx, e) = locked("early-commit", true).await;
    assert!(e.do_ready(&mut ctx).await.ok);
    assert!(e.do_commit(&mut ctx).await.ok);
    let c = e.committed_at(&mut ctx).await;
    assert!(c + W < e.t1);
    warp_to(&mut ctx, c + W).await;
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok, "claim window over");
    assert!(!send(&mut ctx, e.refund(), &[]).await.ok, "refund still closed before t1");
    warp_to(&mut ctx, e.t1 - 1).await;
    assert!(!send(&mut ctx, e.refund(), &[]).await.ok);
    warp_to(&mut ctx, e.t1).await;
    assert!(send(&mut ctx, e.refund(), &[]).await.ok, "refund at t1");
}

#[tokio::test]
async fn failed_claim_attempts_leave_the_escrow_unchanged_then_the_real_claim_works() {
    let (mut ctx, e) = locked("resend", true).await;
    e.open_claim(&mut ctx).await;
    for s in [e.b.to_bytes(), [0u8; 32]] {
        assert!(!send(&mut ctx, e.claim_with(s), &[]).await.ok);
    }
    e.assert_intact(&mut ctx, AMOUNT, "failed attempts").await;
    assert!(send(&mut ctx, e.claim(), &[]).await.ok);
    assert!(!send(&mut ctx, e.claim(), &[]).await.ok);
    assert!(!send(&mut ctx, e.refund(), &[]).await.ok);
    assert_eq!(tok(&mut ctx, &e.claim_tok).await, Some(AMOUNT));
}

#[tokio::test]
async fn normal_instructions_cannot_open_a_strict_escrow() {
    use anchor_lang::{InstructionData, ToAccountMetas};
    use solana_sdk::instruction::Instruction;
    let (mut ctx, e) = locked("mix", true).await;
    let tp = anchor_spl::token::spl_token::id();
    let claim = Instruction { program_id: program::id(), accounts: program::accounts::Claim { swap: e.swap, vault: e.vault, mint: e.mint, claimer_token: e.claim_tok, refunder: e.refunder.pubkey(), token_program: tp }.to_account_metas(None), data: program::instruction::Claim { secret: e.a.to_bytes() }.data() };
    let refund = Instruction { program_id: program::id(), accounts: program::accounts::Refund { swap: e.swap, vault: e.vault, mint: e.mint, refunder_token: e.ref_tok, refunder: e.refunder.pubkey(), token_program: tp }.to_account_metas(None), data: program::instruction::Refund { secret: e.b.to_bytes() }.data() };
    warp_to(&mut ctx, e.t0 + 10).await; // a normal claim window would be open from t0
    assert!(!send(&mut ctx, claim, &[]).await.ok, "normal claim must not open a strict escrow");
    assert!(!send(&mut ctx, refund, &[]).await.ok, "normal refund must not open a strict escrow");
    e.assert_intact(&mut ctx, AMOUNT, "mix").await;
}

#[test]
fn strict_windows_are_disjoint_exhaustively() {
    let t1 = 10_000i64;
    for ready in [false, true] {
        for committed in [0i64, 1, 5_000, t1 - 1, t1 + 1, 20_000] {
            if committed != 0 && !ready { continue; }
            for now in (0..40_000i64).step_by(7).chain([committed - 1, committed, committed + W - 1, committed + W, committed + W + 1, t1 - 1, t1, t1 + 1]) {
                let claim = program::strict_claim_open(ready, committed, now);
                let refund = program::strict_refund_open(ready, committed, now, t1);
                assert!(!(claim && refund), "overlap at ready={ready} c={committed} now={now}");
                if ready && committed == 0 { assert!(!claim); }
                if !ready { assert!(!claim && refund); }
                if ready && now >= t1.max(committed + W) { assert!(refund && !claim); }
                if ready && committed != 0 && now >= committed && now < committed + W { assert!(claim && !refund); }
            }
        }
    }
}
