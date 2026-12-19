<p align="center">
  <img src="./assets/logo.png" alt="Dark Pool Royale" width="240" />
</p>

<h1 align="center">Dark Pool Royale</h1>

<p align="center">
  <strong>A 60-second blind trading battle royale on Solana powered by MagicBlock Ephemeral Rollups, Onchain Privacy, and VRF.</strong><br/>
  Built for <strong>MagicBlock Solana Blitz v11</strong> — <em>Play the Market: Entertainment Finance</em>.
</p>

<p align="center">
  <a href="https://dark-pool-royale.vercel.app/"><img src="https://img.shields.io/badge/Live_Demo-Play_Now-111318?style=flat-square&logo=vercel&logoColor=white" alt="Live Demo" /></a>
  <a href="https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet"><img src="https://img.shields.io/badge/Solana_Devnet-Deployed-16a34a?style=flat-square&logo=solana&logoColor=white" alt="Solana Devnet" /></a>
  <a href="https://docs.magicblock.gg"><img src="https://img.shields.io/badge/MagicBlock-ER_%7C_Privacy_%7C_VRF-f59e0b?style=flat-square" alt="MagicBlock" /></a>
  <a href="https://www.anchor-lang.com/"><img src="https://img.shields.io/badge/Anchor-1.2.2-512bd4?style=flat-square" alt="Anchor" /></a>
  <a href="https://hermes.pyth.network"><img src="https://img.shields.io/badge/Pyth_Hermes-Live_SOL%2FUSD-2563eb?style=flat-square" alt="Pyth Hermes" /></a>
  <a href="./SECURITY.md"><img src="https://img.shields.io/badge/Security-CrossReadDenied_6013-dc2626?style=flat-square" alt="Security" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="License: MIT" /></a>
</p>

<p align="center">
  <img src="./assets/hero-banner.jpg" alt="Dark Pool Royale Arena Banner" width="760" />
</p>

---

## The Problem

1. **Copy-trading ruins PvP trading games:** On standard public chains, every rival's position is visible live—players just mirror the leader.
2. **Slow finality kills arcade pacing:** Players won't wait for repeated wallet popups just to flip `UP` / `WAIT` / `DOWN` in a 60-second round.
3. **Predictable rules lose tension:** Static trading games let early leaders coast safely to the end.

## Why Dark Pool Royale

- **Blind gameplay (Onchain Privacy):** Moves stay sealed as `SEALED ???` via MagicBlock Ephemeral Permissions during active play.
- **Instant, zero-fee UX model (Ephemeral Rollups):** Player state PDAs delegate for real-time flips and commit back to Solana L1 once at settlement.
- **Unpredictable mid-round VRF twists (`0:30`):** Provably fair randomness triggers **DOUBLE CUT**, **REVERSE SCORING**, or **2X SCORE**.
- **Real ownership & escrow:** Entry buy-ins (`0.05 SOL` × 4 players = `0.20 SOL` pot) settle through onchain room escrow.

## Who It Is For

- **Crypto gamers & casual traders** who want fast 60s competitive action around real `SOL/USD` volatility.
- **Solana & MagicBlock builders** looking for a clean reference using `ephemeral-rollups-sdk 0.18.2` permission CPIs, `delegate_pda`, and `ephemeral-vrf-sdk 0.18.2`.
- **Blitz v11 judges** reviewing Entertainment Finance apps that combine fun 2D arcade UI with real onchain primitives.

## For Judges (60-Second Review)

| Check | Link / Location |
| :--- | :--- |
| **Live Devnet Program** | [`3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`](https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet) |
| **Latest Deploy Tx** | [`4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5`](https://explorer.solana.com/tx/4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5?cluster=devnet) |
| **20s Demo Flow** | Serve `app/` → click **`Fast Demo (20s)`** → toggle **`UP`/`WAIT`/`DOWN`** → watch **`VRF Twist`** → check final standings |
| **Privacy Proof** | Click **`Hidden check`** tab (`probe_player_position` → `CrossReadDenied 6013`) |
| **Onchain Source** | [`programs/dark_pool_royale/src/lib.rs`](./programs/dark_pool_royale/src/lib.rs) (15 instructions) |

## How It Works

1. **Join Lobby:** 4 players enter (`create_room` / `join_room`), funding the `0.20 SOL` pot and permission rent.
2. **Seal Positions:** `start_round` delegates state PDAs (`delegate_player_state`) and locks moves via MagicBlock permissions.
3. **Flip Blindly:** Switch between **`UP [L]`**, **`WAIT [F]`**, and **`DOWN [S]`** as live Pyth Hermes `SOL/USD` ticks stream in. Cross-reads revert with `CrossReadDenied (6013)`.
4. **Mid-Round Twist (`0:30`):** `request_vrf_twist` / `apply_vrf_twist` (`VRF_PROGRAM_IDENTITY`) triggers **DOUBLE CUT**, **REVERSE SCORING**, or **2X SCORE**.
5. **Reveal & Settle (`0:00`):** `undelegate_player_state` commits back to L1, `close_player_permission` reveals moves, `settle_round` eliminates the lowest scorer(s), and winners call `claim_payout`.

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (app/index.html)"]
        UI["2D Cartoon Game Arena"]
        Wallet["Phantom / Solflare / Backpack"]
        Pyth["Pyth Hermes SOL/USD Feed"]
    end

    subgraph L1["Solana Devnet (L1)"]
        Program["Dark Pool Royale Program"]
        Room["Room PDA (Escrow, Pot, Twist)"]
        PState["PlayerState PDA (Move, Score)"]
    end

    subgraph MB["MagicBlock Stack"]
        ER["Ephemeral Rollups (delegate / undelegate)"]
        Perm["Ephemeral Permissions (CPI)"]
        VRF["MagicBlock VRF"]
    end

    Pyth -->|"Live SOL/USD"| UI
    Wallet -->|"Wallet Identity"| UI
    UI -.->|"Simulated Blitz demo loop"| Program
    Program --> Room
    Program --> PState
    PState -->|"delegate_player_state"| ER
    ER -->|"Real-time flips"| Perm
    Perm -->|"Unauthorized read"| Denied["CrossReadDenied (6013)"]
    Room -->|"request_vrf_twist"| VRF
    VRF -->|"apply_vrf_twist"| Room
    ER -->|"MagicIntentBundleBuilder"| Program
```

## Round Lifecycle

```mermaid
sequenceDiagram
    participant P as Player
    participant R as Rival
    participant L1 as Solana L1
    participant ER as Private ER
    participant VRF as MagicBlock VRF

    P->>L1: join_room
    R->>L1: join_room
    L1->>ER: delegate + init_player_permission
    P->>ER: set_position (UP / WAIT / DOWN)
    R--xER: probe_player_position (CrossReadDenied 6013)
    L1->>VRF: request_vrf_twist (0:30)
    VRF-->>L1: apply_vrf_twist
    ER->>L1: undelegate + close_player_permission (0:00)
    L1->>L1: settle_round
    P->>L1: claim_payout
```

## MagicBlock Stack & Instructions (15)

| Phase | Instructions |
| :--- | :--- |
| **Lobby & Setup** | `create_room` · `join_room` · `start_round` |
| **Privacy & ER** | `delegate_player_state` · `init_player_permission` · `set_player_privacy` · `close_player_permission` · `probe_player_position` |
| **Gameplay** | `update_price` · `set_position` |
| **VRF Twist** | `request_vrf_twist` · `apply_vrf_twist` |
| **Settlement** | `undelegate_player_state` · `settle_round` · `claim_payout` |

## Live vs. Simulated Transparency

| Layer | Status | Details |
| :--- | :--- | :--- |
| **Solana Anchor Program** | **Live on Devnet** | All 15 instructions deployed (`3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`). |
| **Pyth `SOL/USD` Feed** | **Live in Browser** | Streams real prices from `hermes.pyth.network`. |
| **Wallet Connect** | **Live in Browser** | Phantom, Solflare, and Backpack support with Explorer links. |
| **Browser Gameplay Loop** | **Simulated Client-Side** | Runs locally in `app/index.html` (no `sendTransaction` in the browser UI yet) so judges can demo in 20s without wallet popups. |

## Quick Start

```bash
# Play frontend locally
npx serve app -l 3000

# Build & deploy program (note --no-idl for Anchor CLI 0.32.1 + anchor-lang 1.2.2)
anchor build
anchor deploy --provider.cluster devnet --no-idl

# Run tests
anchor test --skip-local-validator
```

## Community & Legal

- **Security Policy:** See [`SECURITY.md`](./SECURITY.md) (Devnet MVP, not audited for mainnet)
- **Code of Conduct:** See [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **License:** MIT — see [`LICENSE`](./LICENSE)

## Hackathon Links

- [MagicBlock Solana Blitz v11](https://luma.com/9psgd8hp)
- [Submission Portal (`build.magicblock.app`)](https://build.magicblock.app/?stage=blitz#submit)
- [MagicBlock Docs](https://docs.magicblock.gg)
- [Repository](https://github.com/thesithunyein/dark-pool-royale)
