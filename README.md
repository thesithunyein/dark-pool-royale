<p align="center"> <img src="./assets/logo.png" alt="Dark Pool Royale Logo" width="240" />
</p>

<h1 align="center">Dark Pool Royale</h1>

<p align="center">
<strong>A 60-second blind trading battle royale on Solana powered by MagicBlock Ephemeral Rollups, Onchain Privacy, and VRF.</strong><br/>
Built for <strong>MagicBlock Solana Blitz v11</strong> — <em>Play the Market: Entertainment Finance</em>.
</p>


[MagicBlock](https://www.google.com/search?q=https%3A%2F%2Fdocs.magicblock.gg)
[Anchor](https://www.google.com/search?q=https%3A%2F%2Fwww.anchor-lang.com%2F)
[Rust](https://www.google.com/search?q=.%2Fprograms%2Fdark_pool_royale%2Fsrc%2Flib.rs)
[Pyth Hermes](https://www.google.com/search?q=https%3A%2F%2Fhermes.pyth.network)



<p align="center">
<img src="./assets/hero-banner.jpg" alt="Dark Pool Royale 2D Arcade Arena Banner" width="760" />
</p>

## Table of Contents

* [The Problem](#the-problem)

* [Why Dark Pool Royale](#why-dark-pool-royale)

* [Who It Is For](#who-it-is-for)

* [For Judges (60-Second Review)](#for-judges-60-second-review)

* [How It Works](#how-it-works)

* [System Architecture Diagram](#system-architecture-diagram)

* [MagicBlock Stack Integration](#magicblock-stack-integration)

* [Live vs. Demo Simulation Transparency](#live-vs-demo-simulation-transparency)

* [Quick Start & Local Build](#quick-start--local-build)

* [Security](#security)

* [Code of Conduct](#code-of-conduct)

* [License](#license)

## The Problem

1. **Copy-trading breaks pvp trading games:** On standard public blockchains, every player's open position is readable in real time. Opponents simply mirror the leader or counter-trade the weakest wallet.

2. **Slow confirmations kill arcade pacing:** Players won't wait for repeated wallet popups and L1 finality just to flip from `UP` to `DOWN` during a 60-second round.

3. **Predictable rules get stale fast:** Static trading competitions lose tension halfway through because winners can coast safely on an early lead.

## Why Dark Pool Royale

**Dark Pool Royale** solves all three problems using the **MagicBlock** stack for *Play the Market: Entertainment Finance*:

* **Blind gameplay with onchain privacy:** Player moves stay sealed (`SEALED ???`) behind MagicBlock Ephemeral Permissions during the active round. Nobody can peek or front-run your strategy.

* **Arcade-speed, zero-fee UX model:** Player state PDAs are delegated to Ephemeral Rollups so flips (`UP` / `WAIT` / `DOWN`) happen instantaneously and commit back to Solana L1 once at settlement.

* **Unpredictable mid-round VRF twists:** At `0:30`, a verifiable random twist hits (**DOUBLE CUT**, **REVERSE SCORING**, or **2X SCORE**) so every second counts until `0:00`.

* **Real ownership & escrow:** Entry buy-ins (`0.05 SOL` × 4 players = `0.20 SOL` pot) settle directly through onchain room escrow and payout claims.

## Who It Is For

* **Casual crypto traders & gamers** who want fast, 60-second competitive fun built around real `SOL/USD` volatility without perpetuals complexity.

* **Solana & MagicBlock builders** looking for a clean reference implementation combining `ephemeral-rollups-sdk 0.18.2` permission CPIs, `delegate_pda`, `CrossReadDenied` enforcement, and `ephemeral-vrf-sdk 0.18.2`.

* **Hackathon judges** evaluating real-time Entertainment Finance apps that balance fun UI/UX with verifiable onchain primitives.

## For Judges (60-Second Review)

| Check | Where to Verify | 
| ----- | ----- | 
| **Live Devnet Program** | [`3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`](https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet) | 
| **Latest Deploy Transaction** | [4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5](https://www.google.com/search?q=https%3A%2F%2Fexplorer.solana.com%2Ftx%2F4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5%3Fcluster%3Ddevnet) | 
| **Try the 20s Demo Loop** | Serve `app/` → click **`Fast Demo (20s)`** → toggle **`UP`/`WAIT`/`DOWN`** → watch **`VRF Twist`** → check final standings | 
| **Inspect Privacy Proof** | Click **`Hidden check`** tab (maps directly to `probe_player_position` → `CrossReadDenied 6013`) | 
| **Review Rust Program** | [programs/dark_pool_royale/src/lib.rs](https://www.google.com/search?q=.%2Fprograms%2Fdark_pool_royale%2Fsrc%2Flib.rs) (15 instructions) | 

## How It Works

1. **Join a 4-player lobby:** Players enter the room (`create_room` / `join_room`), pre-funding the `0.20 SOL` prize pot escrow and permission rent.

2. **Seal positions on round start:** `start_round` activates the 60-second clock; each player's state PDA is delegated (`delegate_player_state`) and sealed with MagicBlock permissions (`init_player_permission` / `set_player_privacy`).

3. **Flip positions blindly:** Players switch between **`UP [L]`**, **`WAIT [F]`**, and **`DOWN [S]`** as live Pyth Hermes `SOL/USD` prices move. Rivals remain hidden (`SEALED ???`), and unauthorized cross-reads revert with `CrossReadDenied (6013)`.

4. **Survive the `0:30` VRF Twist:** `request_vrf_twist` calls MagicBlock VRF; `apply_vrf_twist` (restricted to `VRF_PROGRAM_IDENTITY`) triggers **DOUBLE CUT**, **REVERSE SCORING**, or **2X SCORE**.

5. **Commit, reveal & claim:** At `0:00`, `undelegate_player_state` commits final state back to Solana L1, `close_player_permission` reveals positions, `settle_round` eliminates the lowest scorer(s), and survivors call `claim_payout`.

## System Architecture Diagram

```
flowchart TB
    subgraph Client["Frontend Client (app/index.html)"]
        UI["2D Cartoon Game Arena"]
        Wallet["Wallet Adapter (Phantom / Solflare / Backpack)"]
        Pyth["Pyth Hermes SOL/USD Live Feed"]
    end

    subgraph L1["Solana Devnet (L1 Base Layer)"]
        Program["Dark Pool Royale Program\n3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8"]
        Room["Room PDA (Escrow, Pot, Timer, Twist)"]
        PState["PlayerState PDA (Position, Score, Status)"]
    end

    subgraph MB["MagicBlock Real-Time Stack"]
        ER["Ephemeral Rollups (delegate_pda / undelegate)"]
        Perm["Ephemeral Permissions (Create / Update / Close CPI)"]
        VRF["MagicBlock VRF (VRF_PROGRAM_IDENTITY)"]
    end

    Pyth -->|"Live SOL/USD price ticks"| UI
    Wallet -->|"Devnet identity & Explorer links"| UI
    UI -.->|"Simulated Blitz demo loop"| Program
    Program --> Room
    Program --> PState

    PState -->|"delegate_player_state"| ER
    ER -->|"Zero-fee real-time flips (UP / WAIT / DOWN)"| Perm
    Perm -->|"Unauthorized cross-read"| Denied["CrossReadDenied (Error 6013)"]
    Room -->|"request_vrf_twist (0:30)"| VRF
    VRF -->|"Verified randomness (apply_vrf_twist)"| Room
    ER -->|"MagicIntentBundleBuilder (0:00 settle)"| Program
    Program -->|"settle_round & claim_payout"| Room

```

### Round Lifecycle Flow

```
sequenceDiagram
    participant P as Player (You)
    participant R as Rival (Hidden)
    participant L1 as Solana L1 Program
    participant ER as MagicBlock Private ER
    participant VRF as MagicBlock VRF

    P->>L1: join_room (escrow buy-in)
    R->>L1: join_room (escrow buy-in)
    L1->>ER: delegate_player_state + init_player_permission
    Note over ER: Round LIVE (60s) - Moves Sealed
    P->>ER: set_position (UP / WAIT / DOWN)
    R--xER: probe_player_position -> CrossReadDenied (6013)
    Note over L1,VRF: At 0:30 Mid-Round Twist
    L1->>VRF: request_vrf_twist
    VRF-->>L1: apply_vrf_twist (DOUBLE CUT / REVERSE / 2X)
    Note over L1,ER: At 0:00 Settlement
    ER->>L1: undelegate_player_state + close_player_permission
    L1->>L1: settle_round (eliminate bottom player)
    P->>L1: claim_payout (split 0.20 SOL pot)

```

## MagicBlock Stack Integration

All core MagicBlock primitives are wired inside [programs/dark_pool_royale/src/lib.rs](https://www.google.com/search?q=.%2Fprograms%2Fdark_pool_royale%2Fsrc%2Flib.rs):

| MagicBlock Capability | Implementation in `lib.rs` | Game Role | 
| ----- | ----- | ----- | 
| **Ephemeral Rollups** | `delegate_pda` (`delegate_player_state`) & `MagicIntentBundleBuilder` (`undelegate_player_state`) | Delegates player state for instant position flips and commits back to Solana L1 at settlement. | 
| **Onchain Privacy** | `CreateEphemeralPermissionCpi` · `UpdateEphemeralPermissionCpi` · `CloseEphemeralPermissionCpi` | Seals each player's live move PDA during the active round. | 
| **Cross-Read Guard** | `probe_player_position` → `CrossReadDenied` (`6013`) | Proves unauthorized mid-round position reads fail onchain. | 
| **Verifiable Randomness** | `create_request_randomness_ix` (`request_vrf_twist`) & `VRF_PROGRAM_IDENTITY` (`apply_vrf_twist`) | Drives fair, tamper-proof mid-round twists at `0:30`. | 

### Complete Onchain Instruction Set (15 Instructions)

| Phase | Instructions | 
| ----- | ----- | 
| **Lobby & Setup** | `create_room` · `join_room` · `start_round` | 
| **Privacy & ER** | `delegate_player_state` · `init_player_permission` · `set_player_privacy` · `close_player_permission` · `probe_player_position` | 
| **Gameplay** | `update_price` · `set_position` | 
| **VRF Twist** | `request_vrf_twist` · `apply_vrf_twist` | 
| **Settlement** | `undelegate_player_state` · `settle_round` · `claim_payout` | 

## Live vs. Demo Simulation Transparency

| Layer | Status | Details | 
| ----- | ----- | ----- | 
| **Solana Anchor Program** | **Live on Devnet** | All 15 instructions, MagicBlock permission CPIs, `CrossReadDenied (6013)`, and VRF twist logic deployed to `3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`. | 
| **Pyth `SOL/USD` Feed** | **Live in Browser** | Real-time price updates from Pyth Hermes (`0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`). | 
| **Wallet Connect** | **Live in Browser** | Detects Phantom, Solflare, and Backpack with devnet Explorer links. | 
| **Browser Round Loop (`PLAY` / `Fast Demo (20s)`)** | **Simulated Client-Side** | Runs locally in `app/index.html` (no `sendTransaction` call in the browser UI yet) so judges can experience the full round, twist flash, and privacy probe instantly with zero wallet popup friction. | 

## Quick Start & Local Build

### Play the Frontend Locally

```
npx serve app -l 3000

```

Open `http://localhost:3000` and click **`Fast Demo (20s)`** (or **`PLAY`** for 60s).

### Build & Deploy Program

```
anchor build
anchor deploy --provider.cluster devnet --no-idl

```

> **Note:** Use `--no-idl` when deploying with Anchor CLI `0.32.1` alongside `anchor-lang 1.2.2` (required by `ephemeral-rollups-sdk 0.18.2`). Clients load the IDL from `target/idl/dark_pool_royale.json`.

### Run Tests

```
anchor test --skip-local-validator

```

## Security

* **Access Control & Privacy:** Player positions are gated by MagicBlock Ephemeral Permissions (`Create`/`Update`/`CloseEphemeralPermissionCpi`). Unauthorized reads trigger `CrossReadDenied` (`6013`).

* **VRF Caller Verification:** `apply_vrf_twist` enforces `VRF_PROGRAM_IDENTITY` signer validation so only verified MagicBlock VRF callbacks can alter the mid-round twist.

* **Deterministic PDA Escrow:** Room funds and payouts are isolated in program-derived accounts and restricted to round winners via `claim_payout`.

* **Network Scope:** This hackathon MVP is deployed strictly on **Solana Devnet**. It has **not** undergone a third-party mainnet security audit—do not deploy with real user funds on mainnet without a formal audit.

* **Reporting Vulnerabilities:** Please open a private report to the repository maintainer before disclosing any suspected smart contract issue publicly.

## Code of Conduct

We are committed to maintaining a welcoming, respectful, and inclusive community for all players, builders, and hackathon reviewers:

* Be respectful and constructive in issues, pull requests, and feedback.

* No harassment, hate speech, personal attacks, or spam.

* Respect project licensing and give credit when reusing code or game assets.

* Violations may be reported to the repository maintainer and can result in removal from discussions.

## License

This project is licensed under the **MIT License**.

```
Copyright (c) 2026 Sithu Nyein

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.

```

## Hackathon Links

* **Event:** [MagicBlock Solana Blitz v11](https://luma.com/9psgd8hp)

* **Submission Portal:** [build.magicblock.app](https://build.magicblock.app/?stage=blitz#submit)

* **MagicBlock Docs:** [docs.magicblock.gg](https://www.google.com/search?q=https%3A%2F%2Fdocs.magicblock.gg)

* **Repository:** [github.com/thesithunyein/dark-pool-royale](https://github.com/thesithunyein/dark-pool-royale)

* **Built by:** Sithu Nyein