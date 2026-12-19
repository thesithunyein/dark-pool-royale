<p align="center">
  <img src="./assets/logo.png" width="110" alt="Dark Pool Royale Logo" />
</p>

<h1 align="center">Dark Pool Royale</h1>

<p align="center">
  4-player blind trading battle royale on Solana built for <strong>MagicBlock Solana Blitz v11</strong> (Entertainment Finance).
</p>

Players buy in to a `SOL/USD` escrow pot, delegate their `PlayerState` PDA to a MagicBlock Private Ephemeral Rollup (TEE), trade silently with session keys, survive a mid-round VRF twist, and reveal everything at settlement.

## Devnet Deployment
- **Program ID:** `3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`
- **Network:** Solana Devnet (`https://api.devnet.solana.com`)
- **Latest Deploy Tx:** `4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5`
- **Explorer:** https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet

## Live App (`app/index.html`)
Zero-build, borderless arena matching the tri-color **Dark Pool** `D` identity (`#facc15` yellow, `#ea580c` orange, `#16a34a` green on `#0b0e11`):
- **One-click `Fast Demo (20s)`:** fills bots, triggers the `CrossReadDenied (6013)` privacy probe toast, flashes the mid-round VRF twist banner (`DOUBLE CUT`, `REVERSE SCORING`, or `2X SCORE`), and reveals all moves at `0:00`
- **Solana Wallets:** Phantom, Solflare, and Backpack with live devnet SOL balance
- **Pyth Hermes `SOL/USD` Feed:** live price polling with automatic `Pyth live` status dot
- **Devnet Controls Modal:** `Create Room`, `Join Room` (fresh ephemeral session key), `Start On-Chain`, and `Push Pyth Price` with Explorer tx links

Run locally:

    npx serve app

Or deploy `app/` directly to Vercel, Netlify, or GitHub Pages.

## Architecture & On-Chain Instructions
Built with `anchor-lang 1.2.2`, `ephemeral-rollups-sdk 0.18.2` (`anchor`, `access-control`, `vrf`), and `ephemeral-vrf-sdk 0.18.2`.

- **Lobby & Escrow:** `create_room`, `join_room` (pre-funds `PlayerState` PDA with ephemeral permission rent), `start_round`
- **Private ER Delegation:** `delegate_player_state` (`delegate_pda` with `DelegateConfig`)
- **Ephemeral Permissions:**
  - `init_player_permission` (`CreateEphemeralPermissionCpi` on the ER)
  - `set_player_privacy` (`UpdateEphemeralPermissionCpi` restricting `TX_LOGS_FLAG | TX_MESSAGE_FLAG | TX_BALANCES_FLAG` to the player owner)
  - `close_player_permission` (`CloseEphemeralPermissionCpi` refunding rent to the `PlayerState` PDA)
- **Privacy Proof Hook:** `probe_player_position` (returns `CrossReadDenied` / error `6013` when another wallet reads a private player state)
- **Live Trading:** `update_price` (price input scaled by `1e6`), `set_position` (session-key trades: `Long`, `Short`, `Flat`)
- **Mid-Round VRF Twist:** `request_vrf_twist` (`create_request_randomness_ix`) and `apply_vrf_twist` (callback gated by `VRF_PROGRAM_IDENTITY`), rolling `DoublePnl`, `InvertScoring`, or `DoubleCut`
- **Settlement & Payout:** `undelegate_player_state` (`MagicIntentBundleBuilder::commit_and_undelegate`), `settle_round`, `claim_payout`

## Repository Layout
- `assets/logo.png`: Official tri-color **Dark Pool** `D` logo
- `app/index.html`, `app/favicon.png`, `app/logo.png`, `app/logo-transparent.png`: Live arena with embedded logo, browser favicon, Pyth Hermes feed, and devnet controls
- `programs/dark_pool_royale/src/lib.rs`: Anchor program with MagicBlock Private ER, Permission, and VRF CPIs
- `programs/dark_pool_royale/src/state.rs`: `Room`, `PlayerState`, `RoomStatus`, `Direction`, `TwistType`, and integer basis-point PnL math
- `programs/dark_pool_royale/src/errors.rs`: Custom program errors including `CrossReadDenied` (`6013`)
- `tests/dark_pool_royale.ts`: End-to-end test scaffold covering room creation, joining, session-key trades, and price movement

## Build & Deploy
Run inside WSL from the repo root:

    anchor build
    anchor deploy --provider.cluster devnet --no-idl

`--no-idl` skips the optional on-chain IDL upload step when using Anchor CLI `0.32.1` with `anchor-lang 1.2.2`. Clients load `target/idl/dark_pool_royale.json` directly.