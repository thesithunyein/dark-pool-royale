&lt;p align=&quot;center&quot;&gt;
  &lt;img src=&quot;./assets/logo.png&quot; alt=&quot;Dark Pool Royale&quot; width=&quot;260&quot; /&gt;
&lt;/p&gt;

&lt;h1 align=&quot;center&quot;&gt;Dark Pool Royale&lt;/h1&gt;

&lt;p align=&quot;center&quot;&gt;
  &lt;strong&gt;A 60-second blind trading battle royale built on Solana with MagicBlock Ephemeral Rollups, Onchain Privacy, and VRF.&lt;/strong&gt;&lt;br/&gt;
  Built for &lt;strong&gt;MagicBlock Solana Blitz v11&lt;/strong&gt; — &lt;em&gt;Play the Market: Entertainment Finance&lt;/em&gt;.
&lt;/p&gt;

&lt;p align=&quot;center&quot;&gt;
  &lt;a href=&quot;https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet&quot;&gt;
    &lt;img src=&quot;https://img.shields.io/badge/Solana_Devnet-Deployed-16a34a?style=flat-square&amp;logo=solana&amp;logoColor=white&quot; alt=&quot;Solana Devnet Deployed&quot; /&gt;
  &lt;/a&gt;
  &lt;a href=&quot;https://docs.magicblock.gg&quot;&gt;
    &lt;img src=&quot;https://img.shields.io/badge/MagicBlock-ER_%7C_Privacy_%7C_VRF-f59e0b?style=flat-square&quot; alt=&quot;MagicBlock Stack&quot; /&gt;
  &lt;/a&gt;
  &lt;a href=&quot;https://hermes.pyth.network&quot;&gt;
    &lt;img src=&quot;https://img.shields.io/badge/Pyth_Hermes-Live_SOL%2FUSD-2563eb?style=flat-square&quot; alt=&quot;Pyth Live Feed&quot; /&gt;
  &lt;/a&gt;
  &lt;a href=&quot;https://build.magicblock.app/?stage=blitz#submit&quot;&gt;
    &lt;img src=&quot;https://img.shields.io/badge/Blitz_v11-Entertainment_Finance-ea580c?style=flat-square&quot; alt=&quot;Solana Blitz v11&quot; /&gt;
  &lt;/a&gt;
&lt;/p&gt;

&lt;p align=&quot;center&quot;&gt;
  &lt;img src=&quot;./assets/hero-banner.jpg&quot; alt=&quot;Dark Pool Royale 2D Arcade Arena Banner&quot; width=&quot;760&quot; /&gt;
&lt;/p&gt;

---

## Why Dark Pool Royale Fits *Play the Market: Entertainment Finance*

Trading is usually solitary and spreadsheet-heavy. **Dark Pool Royale** turns live `SOL/USD` market action into a fast, high-tension multiplayer arcade game:

- **4 players, 1 prize pot (`0.20 SOL`), 60 seconds.**
- **Blind positions (Onchain Privacy):** Pick **UP**, **WAIT**, or **DOWN** while rival moves stay sealed as `SEALED ???` until the final buzzer. Nobody can copy-trade or front-run your calls.
- **Mid-round VRF Twist (`0:30`):** A verifiable random twist hits halfway through — e.g. **DOUBLE CUT** (bottom 2 eliminated), **REVERSE SCORING**, or **2X SCORE**.
- **Real ownership & instant game feel:** Built to combine zero-fee, real-time **MagicBlock Ephemeral Rollups** UX with onchain Solana escrow and prize payouts.

---

## Live Devnet Deployment

| Item | Value |
| :--- | :--- |
| **Cluster** | Solana Devnet (`https://api.devnet.solana.com`) |
| **Program ID** | [`3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`](https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet) |
| **Latest Deploy Tx** | [4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5](https://www.google.com/search?q=https%3A%2F%2Fexplorer.solana.com%2Ftx%2F4wTbAs5iga21nDLGPPaUcwKpyBrWDVEjhsCm1u9naG7Hz9qHCJyN66a4VjB3E2VQGaqfdSmytc83iNiv1rGSHTS5%3Fcluster%3Ddevnet) |
| **Price Oracle** | Pyth Hermes `SOL/USD` (`0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`) |
| **SDK Stack** | `anchor-lang 1.2.2` · `ephemeral-rollups-sdk 0.18.2` (`anchor`, `access-control`, `vrf`) · `ephemeral-vrf-sdk 0.18.2` |

---

## MagicBlock Stack Integration (Onchain Rust Program)

All core MagicBlock primitives are wired inside [programs/dark\_pool\_royale/src/lib.rs](https://www.google.com/search?q=.%2Fprograms%2Fdark_pool_royale%2Fsrc%2Flib.rs):

| MagicBlock Capability | Implementation in `lib.rs` | Game Role |
| :--- | :--- | :--- |
| **Ephemeral Rollups (Real-Time / Zero-Fee UX)** | `delegate_pda` (`delegate_player_state`) & `MagicIntentBundleBuilder` (`undelegate_player_state`) | Delegates player state PDAs for instant, low-latency position flips (`UP` / `WAIT` / `DOWN`), then commits back to Solana L1 at settlement. |
| **Onchain Privacy (Permission CPIs)** | `CreateEphemeralPermissionCpi` (`init_player_permission`), `UpdateEphemeralPermissionCpi` (`set_player_privacy`), `CloseEphemeralPermissionCpi` (`close_player_permission`) | Seals each player's live move PDA during the active round so opponents cannot read positions mid-game. |
| **Cross-Read Protection Proof** | `probe_player_position` → emits `CrossReadDenied` (`6013`) | Verifies unauthorized reads of another player's sealed position fail onchain during active play. |
| **Verifiable Randomness (VRF)** | `create_request_randomness_ix` (`request_vrf_twist`) & `VRF_PROGRAM_IDENTITY` check (`apply_vrf_twist`) | Triggers a provably fair mid-round twist at `0:30` (`DOUBLE CUT`, `REVERSE SCORING`, or `2X SCORE`) that nobody can predict or manipulate. |

### Complete Onchain Instruction Set (15 Instructions)

| Phase | Instructions |
| :--- | :--- |
| **Lobby & Round Setup** | `create_room` · `join_room` · `start_round` |
| **Privacy & Delegation** | `delegate_player_state` · `init_player_permission` · `set_player_privacy` · `close_player_permission` · `probe_player_position` |
| **Live Gameplay** | `update_price` · `set_position` |
| **VRF Twist** | `request_vrf_twist` · `apply_vrf_twist` |
| **Settlement & Payout** | `undelegate_player_state` · `settle_round` · `claim_payout` |

---

## Live vs. Demo Simulation Transparency

We keep our hackathon submission strictly honest about what runs live in the browser vs. on devnet:

| Layer | Current Status | Details |
| :--- | :--- | :--- |
| **Solana Anchor Program** | **Live on Devnet** | All 15 instructions, MagicBlock permission CPIs, `CrossReadDenied` check, and VRF twist logic compiled and deployed (`3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`). |
| **Pyth `SOL/USD` Price Feed** | **Live in Browser** | Streams real-time prices from Pyth Hermes (`hermes.pyth.network`). |
| **Wallet Connection** | **Live in Browser** | Detects Phantom, Solflare, and Backpack wallets with devnet Explorer links. |
| **Browser Gameplay Loop (`PLAY` / `Fast Demo (20s)`)** | **Simulated Client-Side** | Runs locally in `app/index.html` (no `sendTransaction` call in the browser UI yet) so judges can experience the full blind round, `Hidden check` probe, VRF twist flash, and reveal in 20 seconds without wallet popups. |

---

## Quick Start (60-Second Judge Flow)

1. Open `app/index.html` locally (or serve with `npx serve app -l 3000`).
2. Click **`Fast Demo (20s)`** (or **`PLAY`** for the full 60-second round).
3. Switch positions using **`UP` `[L]`**, **`WAIT` `[F]`**, or **`DOWN` `[S]`** while watching your real-time PnL and `✓ SAFE` / `▲ AT RISK` status.
4. Click **`Hidden check`** to inspect the `CrossReadDenied (6013)` privacy model proof.
5. Watch the **`VRF Twist`** hit mid-round and reveal final standings at `0:00`.

### Build & Deploy Program Locally

```bash
anchor build
anchor deploy --provider.cluster devnet --no-idl
```

> **Note:** Use `--no-idl` when deploying with Anchor CLI `0.32.1` alongside `anchor-lang 1.2.2` (required by `ephemeral-rollups-sdk 0.18.2`). Clients load the generated IDL directly from `target/idl/dark_pool_royale.json`.

### Run Tests

```bash
anchor test --skip-local-validator
```

---

## Project Structure

```text
dark-pool-royale/
├── Anchor.toml                         # Devnet & localnet program IDs
├── Cargo.toml                          # Workspace manifest
├── programs/dark_pool_royale/
│   ├── Cargo.toml                      # anchor-lang 1.2.2 + MagicBlock 0.18.2 SDKs
│   └── src/
│       ├── lib.rs                      # 15 instructions (ER, Permissions, VRF, Escrow)
│       ├── state.rs                    # Room & PlayerState PDAs
│       └── errors.rs                   # Includes CrossReadDenied (6013)
├── tests/
│   └── dark_pool_royale.ts             # Anchor integration test suite
├── app/
│   ├── index.html                      # 2D cartoon arcade client + live Pyth feed
│   ├── art/                            # Vault skyline backdrop, hero banner, stickers
│   ├── avatars/                        # 4 custom 2D cartoon trader avatars
│   ├── logo.png                        # DARK POOL wordmark logo
│   └── favicon.png                     # Browser tab icon
└── assets/                             # README & submission showcase graphics
```

---

## Hackathon Submission Info

- **Event:** MagicBlock Solana Blitz v11 (`https://luma.com/9psgd8hp`)
- **Theme:** *Play the Market: Entertainment Finance*
- **Portal:** `https://build.magicblock.app/?stage=blitz#submit`
- **Repository:** `https://github.com/thesithunyein/dark-pool-royale`
- **Built by:** Sithu Nyein