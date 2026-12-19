# Dark Pool Royale (Steps 1-5 Scaffold)

Blind trading battle royale on Solana built for **Solana Blitz v11** (Entertainment Finance).

## What's included
- `Anchor.toml` & `Cargo.toml` configured for `anchor 0.32.1` and `ephemeral-rollups-sdk 0.18` (`anchor`, `vrf` features).
- `programs/dark_pool_royale/src/state.rs`: `Room`, `PlayerState`, `RoomStatus`, `Direction`, `TwistType`, and integer basis-point PnL math.
- `programs/dark_pool_royale/src/errors.rs`: Custom errors including `CrossReadDenied`.
- `programs/dark_pool_royale/src/lib.rs`:
  - `create_room` / `join_room` / `start_round` (escrowed SOL pot in Vault PDA)
  - `delegate_player_state` (MagicBlock ER delegation hook)
  - `set_player_privacy` & `probe_player_position` (Private ER privacy flag + Tenor-style failed-read proof)
  - `set_position` (session-key trades with zero popups)
  - `update_price` (Pyth price update entry point)
  - `apply_vrf_twist` (mid-round twist: `DoublePnl`, `InvertScoring`, `DoubleCut`)
  - `undelegate_player_state` (`MagicIntentBundleBuilder` commit + undelegate)
  - `settle_round` & `claim_payout` (ranking, elimination cutline, pot split)
- `tests/dark_pool_royale.ts`: E2E test flow covering room join, privacy denial proof, session-key trades, and price movement.

## Next steps on your machine
1. Generate a fresh program ID with `anchor keys sync` and replace the placeholder ID in `Anchor.toml` and `lib.rs`.
2. Wire the exact `CreateEphemeralPermissionCpi` and `#[vrf]`/`#[vrf_callback]` account macros from your installed `ephemeral-rollups-sdk 0.18.x` docs (`docs.magicblock.gg`).
3. Run `anchor build && anchor deploy --provider.cluster devnet`.
4. Proceed to **Step 6-8**: Next.js arena UI, live Pyth Hermes feed, and "Try to Peek" privacy drawer.
