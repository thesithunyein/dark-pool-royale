use anchor_lang::prelude::*;

#[error_code]
pub enum RoyaleError {
    #[msg("Room is not accepting new players.")]
    RoomNotOpen,
    #[msg("Room is full.")]
    RoomFull,
    #[msg("Player already joined this room.")]
    AlreadyJoined,
    #[msg("Round is not currently live.")]
    RoundNotLive,
    #[msg("Round has not ended yet.")]
    RoundNotEnded,
    #[msg("Round is not settled yet.")]
    RoundNotSettled,
    #[msg("Caller is not authorized to trade for this player.")]
    UnauthorizedTrader,
    #[msg("Caller is not authorized to modify this room.")]
    UnauthorizedHost,
    #[msg("Invalid price feed value.")]
    InvalidPrice,
    #[msg("Mid-round VRF twist already triggered.")]
    TwistAlreadyTriggered,
    #[msg("Mid-round twist cannot trigger yet.")]
    TwistTooEarly,
    #[msg("Player has been eliminated.")]
    PlayerEliminated,
    #[msg("Payout already claimed.")]
    AlreadyClaimed,
    #[msg("Insufficient players to settle round.")]
    NotEnoughPlayers,
    #[msg("Cross-player read denied while position is private.")]
    CrossReadDenied,
}
