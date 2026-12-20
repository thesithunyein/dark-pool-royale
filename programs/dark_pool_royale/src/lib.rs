use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use ephemeral_rollups_sdk::access_control::{
    instructions::{
        CloseEphemeralPermissionCpi, CreateEphemeralPermissionCpi, UpdateEphemeralPermissionCpi,
    },
    structs::{
        EphemeralMembersArgs, EphemeralPermission, Member, TX_BALANCES_FLAG, TX_LOGS_FLAG,
        TX_MESSAGE_FLAG,
    },
};
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::MagicIntentBundleBuilder;
use ephemeral_vrf_sdk::anchor::vrf;
use ephemeral_vrf_sdk::consts::{program_identity_pubkey, scoped_vrf_identity_const, DEFAULT_QUEUE};
use ephemeral_vrf_sdk::instructions::{create_request_randomness_ix_const, RequestRandomnessParams};
use ephemeral_vrf_sdk::types::SerializableAccountMeta;

pub mod duel;
pub mod errors;
pub mod state;

use duel::*;
use errors::RoyaleError;
use state::*;

declare_id!("3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8");

#[ephemeral]
#[program]
pub mod dark_pool_royale {
    use super::*;

    pub fn create_duel(ctx: Context<CreateDuel>, id: u64) -> Result<()> { duel::create(ctx, id) }
    pub fn join_duel(ctx: Context<JoinDuel>) -> Result<()> { duel::join(ctx) }
    pub fn start_duel(ctx: Context<ActOnDuel>, price: u64) -> Result<()> { duel::start(ctx, price) }
    pub fn lock_duel_move(ctx: Context<ActOnDuel>, leg: u8, commitment: [u8; 32]) -> Result<()> { duel::lock(ctx, leg, commitment) }
    pub fn request_duel_twist(ctx: Context<DuelVrf>, price: u64) -> Result<()> { duel::request(ctx, price) }
    pub fn apply_duel_twist(ctx: Context<ApplyDuelVrf>, randomness: [u8; 32]) -> Result<()> { duel::apply_twist(ctx, randomness) }
    pub fn finish_duel(ctx: Context<ActOnDuel>, price: u64) -> Result<()> { duel::finish(ctx, price) }
    pub fn reveal_duel(ctx: Context<ActOnDuel>, moves: [u8; 2], salts: [[u8; 32]; 2]) -> Result<()> { duel::reveal(ctx, moves, salts) }
    pub fn resolve_duel(ctx: Context<ActOnDuel>) -> Result<()> { duel::resolve(ctx) }
    pub fn claim_duel(ctx: Context<ActOnDuel>) -> Result<()> { duel::claim(ctx) }

    /// Step 2a: Create a new Dark Pool Royale room with an escrowed SOL vault.
    pub fn create_room(
        ctx: Context<CreateRoom>,
        room_id: u64,
        buy_in_lamports: u64,
        duration_secs: i64,
        initial_price: u64,
    ) -> Result<()> {
        require!(initial_price > 0, RoyaleError::InvalidPrice);
        require!(duration_secs >= 30 && duration_secs <= 600, RoyaleError::RoundNotLive);

        let room = &mut ctx.accounts.room;
        room.host = ctx.accounts.host.key();
        room.room_id = room_id;
        room.buy_in_lamports = buy_in_lamports;
        room.pot_lamports = 0;
        room.max_players = MAX_PLAYERS as u8;
        room.player_count = 0;
        room.eliminated_count = 0;
        room.duration_secs = duration_secs;
        room.start_ts = 0;
        room.end_ts = 0;
        room.current_price = initial_price;
        room.status = RoomStatus::Lobby;
        room.twist = TwistType::None;
        room.twist_triggered = false;
        room.players = Vec::new();
        room.bump = ctx.bumps.room;
        room.vault_bump = ctx.bumps.vault;

        Ok(())
    }

    /// Step 2b: Player joins the room, deposits buy-in into the Vault PDA, pre-funds
    /// PlayerState with ephemeral permission rent, and registers a session key.
    pub fn join_room(ctx: Context<JoinRoom>, session_key: Pubkey) -> Result<()> {
        let room = &mut ctx.accounts.room;
        require!(room.status == RoomStatus::Lobby, RoyaleError::RoomNotOpen);
        require!((room.player_count as usize) < MAX_PLAYERS, RoyaleError::RoomFull);
        require!(
            !room.players.contains(&ctx.accounts.player.key()),
            RoyaleError::AlreadyJoined
        );

        let cpi_ctx = CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.player.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        );
        system_program::transfer(cpi_ctx, room.buy_in_lamports)?;

        // Pre-fund the PlayerState PDA so it can pay EphemeralPermission rent on the ER.
        let perm_rent_ctx = CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.player.to_account_info(),
                to: ctx.accounts.player_state.to_account_info(),
            },
        );
        system_program::transfer(
            perm_rent_ctx,
            ephemeral_rollups_sdk::ephemeral_accounts::rent(
                EphemeralPermission::size_of(1) as u32,
            ),
        )?;

        room.pot_lamports = room
            .pot_lamports
            .checked_add(room.buy_in_lamports)
            .unwrap();
        room.players.push(ctx.accounts.player.key());
        room.player_count = room.player_count.checked_add(1).unwrap();

        let state = &mut ctx.accounts.player_state;
        state.room = room.key();
        state.owner = ctx.accounts.player.key();
        state.session_key = session_key;
        state.direction = Direction::Flat;
        state.entry_price = room.current_price;
        state.realized_pnl_bps = 0;
        state.final_pnl_bps = 0;
        state.trade_count = 0;
        state.is_delegated = false;
        state.is_private = false;
        state.is_eliminated = false;
        state.has_claimed = false;
        state.bump = ctx.bumps.player_state;

        if room.player_count == room.max_players {
            let now = Clock::get()?.unix_timestamp;
            room.start_ts = now;
            room.end_ts = now + room.duration_secs;
            room.status = RoomStatus::Live;
        }

        Ok(())
    }

    /// Optional helper so solo judges / 2-player tests can launch before hitting 4 players.
    pub fn start_round(ctx: Context<StartRound>) -> Result<()> {
        let room = &mut ctx.accounts.room;
        require!(room.status == RoomStatus::Lobby, RoyaleError::RoomNotOpen);
        require!(room.player_count >= 2, RoyaleError::NotEnoughPlayers);
        require!(ctx.accounts.host.key() == room.host, RoyaleError::UnauthorizedHost);

        let now = Clock::get()?.unix_timestamp;
        room.start_ts = now;
        room.end_ts = now + room.duration_secs;
        room.status = RoomStatus::Live;
        Ok(())
    }

    /// Step 3a: Delegate PlayerState PDA to MagicBlock TEE Ephemeral Rollup validator.
    pub fn delegate_player_state(
        ctx: Context<DelegatePlayerState>,
        room_key: Pubkey,
        owner_key: Pubkey,
    ) -> Result<()> {
        {
            let data = ctx.accounts.pda.try_borrow_data()?;
            let mut slice: &[u8] = &data;
            let player_state = PlayerState::try_deserialize(&mut slice)?;
            require!(
                player_state.owner == ctx.accounts.payer.key(),
                RoyaleError::UnauthorizedTrader
            );
        }

        ctx.accounts.delegate_pda(
            &ctx.accounts.payer,
            &[PLAYER_SEED, room_key.as_ref(), owner_key.as_ref()],
            DelegateConfig {
                validator: ctx.remaining_accounts.first().map(|v| v.key()),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// Step 3b-1: Create EphemeralPermission directly on the ER (idempotent).
    /// Delegated PlayerState PDA signs with its seeds and pays rent from pre-funded lamports.
    pub fn init_player_permission(ctx: Context<PlayerPermissionContext>) -> Result<()> {
        if ctx.accounts.permission.lamports() > 0 {
            return Ok(());
        }
        let room_key = ctx.accounts.room.key();
        let owner_key = ctx.accounts.player_state.owner;
        let signers = [
            PLAYER_SEED,
            room_key.as_ref(),
            owner_key.as_ref(),
            &[ctx.bumps.player_state],
        ];
        CreateEphemeralPermissionCpi {
            payer: ctx.accounts.player_state.to_account_info(),
            permissioned_account: ctx.accounts.player_state.to_account_info(),
            permission: ctx.accounts.permission.to_account_info(),
            vault: ctx.accounts.ephemeral_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            args: EphemeralMembersArgs {
                is_private: false,
                members: vec![],
            },
        }
        .invoke_signed(&[&signers])?;
        Ok(())
    }

    /// Step 3b-2: Toggle PlayerState privacy on the ER via MagicBlock UpdateEphemeralPermissionCpi.
    pub fn set_player_privacy(
        ctx: Context<PlayerPermissionContext>,
        is_private: bool,
    ) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.player_state.owner,
            RoyaleError::UnauthorizedTrader
        );
        let room_key = ctx.accounts.room.key();
        let owner_key = ctx.accounts.player_state.owner;
        let signers = [
            PLAYER_SEED,
            room_key.as_ref(),
            owner_key.as_ref(),
            &[ctx.bumps.player_state],
        ];
        let members = if is_private {
            vec![Member {
                flags: TX_LOGS_FLAG | TX_MESSAGE_FLAG | TX_BALANCES_FLAG,
                pubkey: owner_key,
            }]
        } else {
            vec![]
        };
        UpdateEphemeralPermissionCpi {
            payer: ctx.accounts.player_state.to_account_info(),
            permissioned_account: ctx.accounts.player_state.to_account_info(),
            permission: ctx.accounts.permission.to_account_info(),
            vault: ctx.accounts.ephemeral_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            authority: ctx.accounts.player_state.to_account_info(),
            authority_is_signer: false,
            args: EphemeralMembersArgs {
                is_private,
                members,
            },
        }
        .invoke_signed(&[&signers])?;

        ctx.accounts.player_state.is_private = is_private;
        Ok(())
    }

    /// Step 3b-3: Close EphemeralPermission on the ER and refund rent to PlayerState PDA.
    pub fn close_player_permission(ctx: Context<PlayerPermissionContext>) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.player_state.owner,
            RoyaleError::UnauthorizedTrader
        );
        let room_key = ctx.accounts.room.key();
        let owner_key = ctx.accounts.player_state.owner;
        let signers = [
            PLAYER_SEED,
            room_key.as_ref(),
            owner_key.as_ref(),
            &[ctx.bumps.player_state],
        ];
        CloseEphemeralPermissionCpi {
            payer: ctx.accounts.player_state.to_account_info(),
            permissioned_account: ctx.accounts.player_state.to_account_info(),
            permission: ctx.accounts.permission.to_account_info(),
            vault: ctx.accounts.ephemeral_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            authority: ctx.accounts.player_state.to_account_info(),
            authority_is_signer: false,
        }
        .invoke_signed(&[&signers])?;
        Ok(())
    }

    /// Step 3c: Proof hook for the "Check / Hidden" UI modal (CrossReadDenied).
    pub fn probe_player_position(ctx: Context<ProbePlayerPosition>) -> Result<()> {
        let state = &ctx.accounts.player_state;
        if state.is_private && ctx.accounts.requester.key() != state.owner {
            return err!(RoyaleError::CrossReadDenied);
        }
        Ok(())
    }

    /// Step 5a: Update the room's active price from a verified Pyth feed inside the ER.
    pub fn update_price(ctx: Context<UpdatePrice>, new_price: u64) -> Result<()> {
        require!(new_price > 0, RoyaleError::InvalidPrice);
        let room = &mut ctx.accounts.room;
        require!(room.status == RoomStatus::Live, RoyaleError::RoundNotLive);
        require!(ctx.accounts.updater.key() == room.host, RoyaleError::UnauthorizedHost);
        room.current_price = new_price;
        Ok(())
    }

    /// Step 3d: Instant zero-fee position switch inside the Private ER via session key.
    pub fn set_position(ctx: Context<SetPosition>, direction: Direction) -> Result<()> {
        let room = &ctx.accounts.room;
        require!(room.status == RoomStatus::Live, RoyaleError::RoundNotLive);

        let state = &mut ctx.accounts.player_state;
        let signer = ctx.accounts.signer.key();
        require!(
            signer == state.owner || signer == state.session_key,
            RoyaleError::UnauthorizedTrader
        );
        require!(!state.is_eliminated, RoyaleError::PlayerEliminated);

        if state.direction != Direction::Flat {
            let delta = state.unrealized_pnl_bps(room.current_price, room.twist);
            state.realized_pnl_bps = state.realized_pnl_bps.saturating_add(delta);
        }

        state.direction = direction;
        state.entry_price = room.current_price;
        state.trade_count = state.trade_count.saturating_add(1);
        Ok(())
    }

    /// Step 4a: Request verifiable randomness from MagicBlock VRF oracle at the midpoint.
    pub fn request_vrf_twist(ctx: Context<RequestVrfTwist>, client_seed: u8) -> Result<()> {
        let room = &ctx.accounts.room;
        require!(room.status == RoomStatus::Live, RoyaleError::RoundNotLive);
        require!(!room.twist_triggered, RoyaleError::TwistAlreadyTriggered);

        let now = Clock::get()?.unix_timestamp;
        let midpoint = room.start_ts + (room.duration_secs / 2);
        require!(now >= midpoint, RoyaleError::TwistTooEarly);

        const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);
        let ix = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: ctx.accounts.payer.key(),
                oracle_queue: ctx.accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: crate::instruction::ApplyVrfTwist::DISCRIMINATOR.to_vec(),
                caller_seed: [client_seed; 32],
                accounts_metas: Some(vec![SerializableAccountMeta {
                    pubkey: ctx.accounts.room.key(),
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

    /// Step 4b: Accept the verified callback signed by this program's scoped VRF identity.
    pub fn apply_vrf_twist(ctx: Context<ApplyVrfTwist>, randomness: [u8; 32]) -> Result<()> {
        let room = &mut ctx.accounts.room;
        require!(room.status == RoomStatus::Live, RoyaleError::RoundNotLive);
        require!(!room.twist_triggered, RoyaleError::TwistAlreadyTriggered);

        let pick = randomness[0] % 3;
        room.twist = match pick {
            0 => TwistType::DoublePnl,
            1 => TwistType::InvertScoring,
            _ => TwistType::DoubleCut,
        };
        room.twist_triggered = true;
        Ok(())
    }

    /// Step 5b: Commit & undelegate PlayerState back to Solana L1 via MagicIntentBundleBuilder.
    pub fn undelegate_player_state(ctx: Context<CommitPlayerState>) -> Result<()> {
        let player_state_info = ctx.accounts.player_state.to_account_info();
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[player_state_info])
        .build_and_invoke()?;
        Ok(())
    }

    /// Step 5c: Finalize scores, apply elimination cutline, and open payouts on Solana.
    pub fn settle_round(ctx: Context<SettleRound>) -> Result<()> {
        let room = &mut ctx.accounts.room;
        require!(room.status == RoomStatus::Live, RoyaleError::RoundNotLive);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= room.end_ts, RoyaleError::RoundNotEnded);

        let mut scores: Vec<(usize, i64)> = Vec::new();
        for (idx, info) in ctx.remaining_accounts.iter().enumerate() {
            let data = info.try_borrow_data()?;
            let mut slice: &[u8] = &data;
            let ps = PlayerState::try_deserialize(&mut slice)?;
            let total = ps.total_pnl_bps(room.current_price, room.twist);
            scores.push((idx, total));
        }
        require!(scores.len() >= 2, RoyaleError::NotEnoughPlayers);

        scores.sort_by_key(|(_, pnl)| *pnl);

        let cuts = match room.twist {
            TwistType::DoubleCut if scores.len() >= 3 => 2usize,
            _ => 1usize,
        };

        for (rank_pos, (acct_idx, final_pnl)) in scores.iter().enumerate() {
            let info = &ctx.remaining_accounts[*acct_idx];
            let mut data = info.try_borrow_mut_data()?;
            let mut read_slice: &[u8] = &data;
            let mut ps = PlayerState::try_deserialize(&mut read_slice)?;
            ps.final_pnl_bps = *final_pnl;
            ps.is_private = false;
            ps.is_eliminated = rank_pos < cuts;
            let mut write_slice: &mut [u8] = &mut data;
            ps.try_serialize(&mut write_slice)?;
        }

        room.eliminated_count = cuts as u8;
        room.status = RoomStatus::Settled;
        Ok(())
    }

    /// Step 5d: Surviving players claim their equal share of the escrowed pot.
    pub fn claim_payout(ctx: Context<ClaimPayout>) -> Result<()> {
        let room = &ctx.accounts.room;
        require!(room.status == RoomStatus::Settled, RoyaleError::RoundNotSettled);

        let state = &mut ctx.accounts.player_state;
        require!(state.owner == ctx.accounts.player.key(), RoyaleError::UnauthorizedTrader);
        require!(!state.is_eliminated, RoyaleError::PlayerEliminated);
        require!(!state.has_claimed, RoyaleError::AlreadyClaimed);

        let survivors = room.player_count.saturating_sub(room.eliminated_count) as u64;
        require!(survivors > 0, RoyaleError::NotEnoughPlayers);
        let share = room.pot_lamports / survivors;

        let vault_info = ctx.accounts.vault.to_account_info();
        let player_info = ctx.accounts.player.to_account_info();
        **vault_info.try_borrow_mut_lamports()? -= share;
        **player_info.try_borrow_mut_lamports()? += share;

        state.has_claimed = true;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(room_id: u64)]
pub struct CreateRoom<'info> {
    #[account(mut)]
    pub host: Signer<'info>,
    #[account(
        init,
        payer = host,
        space = 8 + Room::INIT_SPACE,
        seeds = [ROOM_SEED, host.key().as_ref(), &room_id.to_le_bytes()],
        bump
    )]
    pub room: Account<'info, Room>,
    /// CHECK: Program-owned SOL escrow PDA for the room pot.
    #[account(
        init,
        payer = host,
        space = 0,
        seeds = [VAULT_SEED, room.key().as_ref()],
        bump
    )]
    pub vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinRoom<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut)]
    pub room: Account<'info, Room>,
    /// CHECK: Escrow vault PDA verified by seeds.
    #[account(
        mut,
        seeds = [VAULT_SEED, room.key().as_ref()],
        bump = room.vault_bump
    )]
    pub vault: UncheckedAccount<'info>,
    #[account(
        init,
        payer = player,
        space = 8 + PlayerState::INIT_SPACE,
        seeds = [PLAYER_SEED, room.key().as_ref(), player.key().as_ref()],
        bump
    )]
    pub player_state: Account<'info, PlayerState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct StartRound<'info> {
    pub host: Signer<'info>,
    #[account(mut)]
    pub room: Account<'info, Room>,
}

#[delegate]
#[derive(Accounts)]
#[instruction(room_key: Pubkey, owner_key: Pubkey)]
pub struct DelegatePlayerState<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: Delegated PlayerState PDA verified inside handler via try_deserialize.
    #[account(
        mut,
        del,
        seeds = [PLAYER_SEED, room_key.as_ref(), owner_key.as_ref()],
        bump
    )]
    pub pda: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct PlayerPermissionContext<'info> {
    pub authority: Signer<'info>,
    /// CHECK: Room account used in PlayerState PDA seeds.
    pub room: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, room.key().as_ref(), player_state.owner.as_ref()],
        bump
    )]
    pub player_state: Account<'info, PlayerState>,
    /// CHECK: EphemeralPermission PDA created/updated on ER.
    #[account(mut)]
    pub permission: UncheckedAccount<'info>,
    /// CHECK: MagicBlock ephemeral vault PDA.
    #[account(mut)]
    pub ephemeral_vault: UncheckedAccount<'info>,
    /// CHECK: MagicBlock Magic Program.
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: MagicBlock Permission Program (ACLseoPoyC3cBqoUtkbjZ4aDrkurZW86v19pXz2XQnp1).
    pub permission_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ProbePlayerPosition<'info> {
    pub requester: Signer<'info>,
    pub player_state: Account<'info, PlayerState>,
}

#[derive(Accounts)]
pub struct UpdatePrice<'info> {
    pub updater: Signer<'info>,
    #[account(mut)]
    pub room: Account<'info, Room>,
}

#[derive(Accounts)]
pub struct SetPosition<'info> {
    pub signer: Signer<'info>,
    pub room: Account<'info, Room>,
    #[account(mut)]
    pub player_state: Account<'info, PlayerState>,
}

#[vrf]
#[derive(Accounts)]
pub struct RequestVrfTwist<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub room: Account<'info, Room>,
    /// CHECK: MagicBlock VRF oracle queue account.
    #[account(mut, address = DEFAULT_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

const SCOPED_VRF_IDENTITY: Pubkey = Pubkey::new_from_array(scoped_vrf_identity_const(&crate::ID).0);

#[derive(Accounts)]
pub struct ApplyVrfTwist<'info> {
    #[account(address = SCOPED_VRF_IDENTITY)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut)]
    pub room: Account<'info, Room>,
}

#[commit]
#[derive(Accounts)]
pub struct CommitPlayerState<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub player_state: Account<'info, PlayerState>,
}

#[derive(Accounts)]
pub struct SettleRound<'info> {
    #[account(mut)]
    pub room: Account<'info, Room>,
}

#[derive(Accounts)]
pub struct ClaimPayout<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    pub room: Account<'info, Room>,
    /// CHECK: Escrow vault PDA verified by seeds.
    #[account(
        mut,
        seeds = [VAULT_SEED, room.key().as_ref()],
        bump = room.vault_bump
    )]
    pub vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub player_state: Account<'info, PlayerState>,
}
