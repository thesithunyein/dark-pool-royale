use anchor_lang::prelude::*;

pub const ROOM_SEED: &[u8] = b"room";
pub const VAULT_SEED: &[u8] = b"vault";
pub const PLAYER_SEED: &[u8] = b"player";

pub const MAX_PLAYERS: usize = 4;
pub const BPS_DENOMINATOR: i64 = 10_000;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum RoomStatus {
    Lobby,
    Live,
    Revealing,
    Settled,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum Direction {
    Flat,
    Long,
    Short,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum TwistType {
    None,
    /// PnL swings count 2x after the twist triggers.
    DoublePnl,
    /// Lowest PnL wins instead of highest PnL.
    InvertScoring,
    /// Bottom 2 players are eliminated instead of bottom 1.
    DoubleCut,
}

#[account]
#[derive(InitSpace)]
pub struct Room {
    pub host: Pubkey,
    pub room_id: u64,
    pub buy_in_lamports: u64,
    pub pot_lamports: u64,
    pub max_players: u8,
    pub player_count: u8,
    pub eliminated_count: u8,
    pub duration_secs: i64,
    pub start_ts: i64,
    pub end_ts: i64,
    /// Current oracle price scaled by 1e6 (e.g. $145.25 -> 145_250_000).
    pub current_price: u64,
    pub status: RoomStatus,
    pub twist: TwistType,
    pub twist_triggered: bool,
    #[max_len(4)]
    pub players: Vec<Pubkey>,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct PlayerState {
    pub room: Pubkey,
    pub owner: Pubkey,
    /// Session key allowed to sign rapid zero-fee ER trades.
    pub session_key: Pubkey,
    pub direction: Direction,
    pub entry_price: u64,
    /// Realized cumulative PnL in basis points (integer math only).
    pub realized_pnl_bps: i64,
    /// Final PnL snapshot written at round end / reveal.
    pub final_pnl_bps: i64,
    pub trade_count: u32,
    pub is_delegated: bool,
    pub is_private: bool,
    pub is_eliminated: bool,
    pub has_claimed: bool,
    pub bump: u8,
}

impl PlayerState {
    /// Compute unrealized PnL in integer basis points relative to `current_price`.
    pub fn unrealized_pnl_bps(&self, current_price: u64, twist: TwistType) -> i64 {
        if self.direction == Direction::Flat || self.entry_price == 0 {
            return 0;
        }
        let delta = current_price as i128 - self.entry_price as i128;
        let raw_bps = (delta * BPS_DENOMINATOR as i128) / self.entry_price as i128;
        let signed = match self.direction {
            Direction::Long => raw_bps,
            Direction::Short => -raw_bps,
            Direction::Flat => 0,
        };
        let adjusted = match twist {
            TwistType::DoublePnl => signed * 2,
            TwistType::InvertScoring => -signed,
            _ => signed,
        };
        adjusted.clamp(i64::MIN as i128, i64::MAX as i128) as i64
    }

    pub fn total_pnl_bps(&self, current_price: u64, twist: TwistType) -> i64 {
        self.realized_pnl_bps
            .saturating_add(self.unrealized_pnl_bps(current_price, twist))
    }
}
