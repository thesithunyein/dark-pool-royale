use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use ephemeral_vrf_sdk::anchor::vrf;
use ephemeral_vrf_sdk::consts::{program_identity_pubkey, DEFAULT_QUEUE};
use ephemeral_vrf_sdk::instructions::{
    create_request_randomness_ix_const, RequestRandomnessParams,
};
use ephemeral_vrf_sdk::types::SerializableAccountMeta;
use pyth_solana_receiver_sdk::price_update::{get_feed_id_from_hex, PriceUpdateV2};

pub const LEG_SECONDS: i64 = 30;
const GRACE_SECONDS: i64 = 120;
const LOBBY_SECONDS: i64 = 300;
const STAKE: u64 = 1_000_000;
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);
const SOL_USD_ACCOUNT: Pubkey = pubkey!("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
const SOL_USD_FEED: &str = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const MAX_QUOTE_AGE: u64 = 75;

#[account]
#[derive(InitSpace)]
pub struct Duel {
    pub players: [Pubkey; 2],
    pub deadline: i64,
    pub prices: [u64; 3],
    pub commitments: [[[u8; 32]; 2]; 2],
    pub moves: [[u8; 2]; 2],
    pub scores: [i64; 2],
    pub payouts: [u64; 2],
    pub revealed: [bool; 2],
    pub claimed: [bool; 2],
    pub phase: u8,
    pub twist: u8,
}

const LOBBY: u8 = 0;
const FIRST: u8 = 1;
const VRF: u8 = 2;
const SECOND: u8 = 3;
const REVEAL: u8 = 4;
const SETTLED: u8 = 5;
const REFUNDED: u8 = 6;

impl Duel {
    fn player(&self, key: Pubkey) -> Result<usize> {
        self.players
            .iter()
            .position(|player| *player == key)
            .ok_or_else(|| error!(DuelError::NotPlayer))
    }

    fn record_price(&mut self, index: usize, feed: &PriceUpdateV2, clock: &Clock, min_time: i64) -> Result<()> {
        // Account<PriceUpdateV2> checks the receiver owner and discriminator. The SDK
        // also checks the feed ID, verification level, and maximum age.
        let feed_id = get_feed_id_from_hex(SOL_USD_FEED).map_err(|_| error!(DuelError::BadPrice))?;
        let quote = feed.get_price_no_older_than(clock, MAX_QUOTE_AGE, &feed_id)
            .map_err(|_| error!(DuelError::UnavailableQuote))?;
        require!(quote.publish_time >= min_time, DuelError::CheckpointNotPublished);
        require!(quote.publish_time <= clock.unix_timestamp.saturating_add(5), DuelError::UnavailableQuote);
        require!(quote.price > 0 && u128::from(quote.conf) * 100 <= quote.price as u128, DuelError::BadPrice);
        require!((-18..=6).contains(&quote.exponent), DuelError::BadPrice);
        let shift = quote.exponent + 6;
        let factor = 10i128.pow(shift.unsigned_abs());
        let raw = i128::from(quote.price);
        let scaled = if shift >= 0 { raw * factor } else { raw / factor };
        let price = u64::try_from(scaled).map_err(|_| error!(DuelError::BadPrice))?;
        require!(
            (1_000_000..=10_000_000_000).contains(&price),
            DuelError::BadPrice
        );
        self.prices[index] = price;
        msg!("Verified Pyth SOL/USD checkpoint {}: price_e6={}, publish_time={}", index, price, quote.publish_time);
        Ok(())
    }

    fn score(&self, player: usize) -> i64 {
        let pnl = |leg: usize| {
            let start = self.prices[leg] as i128;
            let delta = (self.prices[leg + 1] as i128 - start) * 10_000 / start;
            match self.moves[player][leg] {
                1 => delta as i64,
                2 => -delta as i64,
                _ => 0,
            }
        };
        match self.twist {
            1 => pnl(0) + 2 * pnl(1),
            2 => pnl(0) - pnl(1),
            3 => pnl(1),
            _ => pnl(0) + pnl(1),
        }
    }
}

fn place_stake<'info>(
    payer: AccountInfo<'info>,
    duel: AccountInfo<'info>,
    system: Pubkey,
) -> Result<()> {
    system_program::transfer(
        CpiContext::new(
            system,
            Transfer {
                from: payer,
                to: duel,
            },
        ),
        STAKE,
    )
}

pub fn create(ctx: Context<CreateDuel>, _id: u64) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    duel.players[0] = ctx.accounts.actor.key();
    duel.deadline = Clock::get()?.unix_timestamp + LOBBY_SECONDS;
    place_stake(
        ctx.accounts.actor.to_account_info(),
        duel.to_account_info(),
        ctx.accounts.system_program.key(),
    )
}

pub fn join(ctx: Context<JoinDuel>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    require!(
        duel.phase == LOBBY && Clock::get()?.unix_timestamp < duel.deadline,
        DuelError::BadPhase
    );
    require!(duel.players[1] == Pubkey::default(), DuelError::Full);
    require_keys_neq!(duel.players[0], ctx.accounts.actor.key(), DuelError::Full);
    duel.players[1] = ctx.accounts.actor.key();
    place_stake(
        ctx.accounts.actor.to_account_info(),
        duel.to_account_info(),
        ctx.accounts.system_program.key(),
    )
}

pub fn start(ctx: Context<PriceCheckpoint>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    require_keys_eq!(
        duel.players[0],
        ctx.accounts.actor.key(),
        DuelError::HostOnly
    );
    require!(
        duel.phase == LOBBY && now < duel.deadline && duel.players[1] != Pubkey::default(),
        DuelError::BadPhase
    );
    duel.record_price(0, &ctx.accounts.sol_usd, &clock, i64::MIN)?;
    duel.phase = FIRST;
    duel.deadline = now + LEG_SECONDS;
    Ok(())
}

pub fn lock(ctx: Context<ActOnDuel>, leg: u8, commitment: [u8; 32]) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let player = duel.player(ctx.accounts.actor.key())?;
    require!(
        (duel.phase == FIRST && leg == 0) || (duel.phase == SECOND && leg == 1),
        DuelError::BadPhase
    );
    require!(
        Clock::get()?.unix_timestamp < duel.deadline,
        DuelError::BadPhase
    );
    require!(commitment != [0; 32], DuelError::BadCommitment);
    duel.commitments[player][leg as usize] = commitment;
    Ok(())
}

pub fn request(ctx: Context<DuelVrf>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    require_keys_eq!(
        duel.players[0],
        ctx.accounts.payer.key(),
        DuelError::HostOnly
    );
    require!(
        duel.phase == FIRST && now >= duel.deadline && now < duel.deadline + GRACE_SECONDS,
        DuelError::BadPhase
    );
    let deadline = duel.deadline;
    duel.record_price(1, &ctx.accounts.sol_usd, &clock, deadline)?;
    duel.phase = VRF;
    duel.deadline = now + GRACE_SECONDS;

    let ix = create_request_randomness_ix_const(
        RequestRandomnessParams {
            payer: ctx.accounts.payer.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: crate::ID,
            callback_discriminator: crate::instruction::ApplyDuelTwist::DISCRIMINATOR.to_vec(),
            caller_seed: duel.key().to_bytes(),
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: duel.key(),
                is_signer: false,
                is_writable: true,
            }]),
            ..Default::default()
        },
        PROGRAM_IDENTITY,
    );
    ctx.accounts
        .invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
    Ok(())
}

pub fn apply_twist(ctx: Context<ApplyDuelVrf>, randomness: [u8; 32]) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let now = Clock::get()?.unix_timestamp;
    require!(
        duel.phase == VRF && now < duel.deadline,
        DuelError::BadPhase
    );
    duel.twist = 1 + randomness[0] % 3;
    duel.phase = SECOND;
    duel.deadline = now + LEG_SECONDS;
    Ok(())
}

pub fn finish(ctx: Context<PriceCheckpoint>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    require_keys_eq!(
        duel.players[0],
        ctx.accounts.actor.key(),
        DuelError::HostOnly
    );
    require!(
        duel.phase == SECOND && now >= duel.deadline && now < duel.deadline + GRACE_SECONDS,
        DuelError::BadPhase
    );
    let deadline = duel.deadline;
    duel.record_price(2, &ctx.accounts.sol_usd, &clock, deadline)?;
    duel.phase = REVEAL;
    duel.deadline = now + GRACE_SECONDS;
    Ok(())
}

pub fn reveal(ctx: Context<ActOnDuel>, moves: [u8; 2], salts: [[u8; 32]; 2]) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let player = duel.player(ctx.accounts.actor.key())?;
    require!(
        duel.phase == REVEAL
            && !duel.revealed[player]
            && Clock::get()?.unix_timestamp < duel.deadline,
        DuelError::BadPhase
    );
    for (leg, &direction) in moves.iter().enumerate() {
        require!(direction <= 2, DuelError::BadCommitment);
        let expected = duel.commitments[player][leg];
        if expected == [0; 32] {
            require!(direction == 0, DuelError::BadCommitment);
            continue;
        }
        let computed = solana_sha256_hasher::hashv(&[
            b"dark-pool-duel-v1",
            duel.key().as_ref(),
            duel.players[player].as_ref(),
            &[leg as u8, direction],
            &salts[leg],
        ])
        .to_bytes();
        require!(expected == computed, DuelError::BadCommitment);
    }
    duel.moves[player] = moves;
    duel.scores[player] = duel.score(player);
    duel.revealed[player] = true;
    Ok(())
}

pub fn resolve(ctx: Context<ActOnDuel>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let now = Clock::get()?.unix_timestamp;
    let pot = STAKE * 2;
    match duel.phase {
        REVEAL if duel.revealed == [true, true] || now >= duel.deadline => {
            duel.payouts = match (duel.revealed, duel.scores[0].cmp(&duel.scores[1])) {
                ([true, false], _) | ([true, true], std::cmp::Ordering::Greater) => [pot, 0],
                ([false, true], _) | ([true, true], std::cmp::Ordering::Less) => [0, pot],
                _ => [STAKE, STAKE],
            };
            duel.phase = SETTLED;
        }
        LOBBY
            if now >= duel.deadline
                || (duel.players[1] == Pubkey::default()
                    && ctx.accounts.actor.key() == duel.players[0]) =>
        {
            duel.payouts = [
                STAKE,
                if duel.players[1] == Pubkey::default() {
                    0
                } else {
                    STAKE
                },
            ];
            duel.phase = REFUNDED;
        }
        VRF if now >= duel.deadline => {
            duel.payouts = [STAKE; 2];
            duel.phase = REFUNDED;
        }
        FIRST | SECOND if now >= duel.deadline + GRACE_SECONDS => {
            duel.payouts = [STAKE; 2];
            duel.phase = REFUNDED;
        }
        _ => return err!(DuelError::BadPhase),
    }
    Ok(())
}

pub fn claim(ctx: Context<ActOnDuel>) -> Result<()> {
    let duel = &mut ctx.accounts.duel;
    let player = duel.player(ctx.accounts.actor.key())?;
    require!(
        duel.phase == SETTLED || duel.phase == REFUNDED,
        DuelError::BadPhase
    );
    let amount = duel.payouts[player];
    require!(amount > 0 && !duel.claimed[player], DuelError::NoPayout);
    duel.sub_lamports(amount)?;
    ctx.accounts.actor.add_lamports(amount)?;
    duel.claimed[player] = true;
    Ok(())
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateDuel<'info> {
    #[account(mut)]
    pub actor: Signer<'info>,
    #[account(init, payer = actor, space = 8 + Duel::INIT_SPACE, seeds = [b"duel", actor.key().as_ref(), &id.to_le_bytes()], bump)]
    pub duel: Account<'info, Duel>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinDuel<'info> {
    #[account(mut)]
    pub actor: Signer<'info>,
    #[account(mut)]
    pub duel: Account<'info, Duel>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ActOnDuel<'info> {
    #[account(mut)]
    pub actor: Signer<'info>,
    #[account(mut)]
    pub duel: Account<'info, Duel>,
}

#[derive(Accounts)]
pub struct PriceCheckpoint<'info> {
    #[account(mut)]
    pub actor: Signer<'info>,
    #[account(mut)]
    pub duel: Account<'info, Duel>,
    #[account(address = SOL_USD_ACCOUNT)]
    pub sol_usd: Account<'info, PriceUpdateV2>,
}

#[vrf]
#[derive(Accounts)]
pub struct DuelVrf<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub duel: Account<'info, Duel>,
    #[account(address = SOL_USD_ACCOUNT)]
    pub sol_usd: Account<'info, PriceUpdateV2>,
    /// CHECK: Fixed MagicBlock Solana VRF queue.
    #[account(mut, address = DEFAULT_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ApplyDuelVrf<'info> {
    #[account(address = crate::SCOPED_VRF_IDENTITY)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut)]
    pub duel: Account<'info, Duel>,
}

#[error_code(offset = 100)]
pub enum DuelError {
    #[msg("This action is unavailable in the current duel phase.")]
    BadPhase,
    #[msg("Duel requires two distinct wallets and has only two seats.")]
    Full,
    #[msg("Only a joined player can take this action.")]
    NotPlayer,
    #[msg("Only the host can submit a price checkpoint.")]
    HostOnly,
    #[msg("The price checkpoint is out of range.")]
    BadPrice,
    #[msg("The move does not match the sealed commitment.")]
    BadCommitment,
    #[msg("This wallet has no unclaimed payout.")]
    NoPayout,
    #[msg("A fresh, fully verified SOL/USD update is unavailable.")]
    UnavailableQuote,
    #[msg("Wait for Pyth to publish a price at or after the leg ended.")]
    CheckpointNotPublished,
}
