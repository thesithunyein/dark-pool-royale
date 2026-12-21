<p align="center">
  <a href="https://dark-pool-royale.vercel.app/"><img src="./app/dungeon-mark.svg" alt="Dark Pool Royale portal logo" width="96" height="96" /></a>
</p>

<h1 align="center">Dark Pool Royale</h1>

<p align="center">A one-minute trading duel in a pixel dungeon on Solana devnet. Read the SOL/USD chart, seal your pick, and adapt when MagicBlock VRF changes the scoring rule.</p>

<p align="center">
  <a href="https://dark-pool-royale.vercel.app/"><strong>Enter the arena</strong></a> ·
  <a href="https://dark-pool-royale.vercel.app/practice.html">Practice solo</a> ·
  <a href="#30-second-demo">Watch the demo</a> ·
  <a href="https://dark-pool-royale.vercel.app/duel.html?room=F43W4TcbF1MRP3zBTaRi9BN1X2R1uUnqdhaxE8W1giws">Watch the verified replay</a>
</p>

## 30-second demo

[![The Dark Pool Royale demo showing the 2× twist and the rival’s DOWN pick](./docs/demo/dark-pool-royale-poster.jpg)](./docs/demo/dark-pool-royale-30s.mp4?raw=true)

[Watch the demo on X](https://x.com/thesithunyein/status/2134923803767754823) · [Captioned MP4](./docs/demo/dark-pool-royale-30s.mp4?raw=true) · [Verify the match on Solana](#verified-match)

The video opens with a live practice pick on a simulated chart, then switches to the verified devnet replay. See why the rival stayed with **DOWN** after MagicBlock doubled second-leg points, then verify the Pyth checkpoints, VRF callback, and claimed payout.

## Try it without a wallet

- [Play a 20-second practice round](https://dark-pool-royale.vercel.app/practice.html) to try the controls against bots.
- [Open the settled duel](https://dark-pool-royale.vercel.app/duel.html?room=F43W4TcbF1MRP3zBTaRi9BN1X2R1uUnqdhaxE8W1giws) to see the actual picks, twist, score, and payout.

Built for [Solana Blitz v11](https://luma.com/9psgd8hp). The one-minute, two-player match is the **Arcade Duels** part. Reading the chart and choosing a direction under time pressure is the **Chart Rider** part.

## Screenshots

### Duel arena

[![Pixel-dungeon duel arena showing the settled match, SOL/USD checkpoints, and transaction proofs](./docs/screenshots/arena.jpg)](https://dark-pool-royale.vercel.app/duel.html?room=F43W4TcbF1MRP3zBTaRi9BN1X2R1uUnqdhaxE8W1giws)

### Practice arena

[![Pixel-dungeon practice arena showing the simulated chart, three bot opponents, and round controls](./docs/screenshots/practice.jpg)](https://dark-pool-royale.vercel.app/practice.html)

## Play a duel

1. Connect a wallet with devnet SOL, create a room, and share the invite. Your opponent can open the link directly or paste it using the chain-link icon. Each player deposits **0.001 devnet SOL**. The host also pays room rent, and both wallets pay transaction fees.
2. Play two **30-second legs**. Pick **UP** (`L`), **WAIT** (`F`), or **DOWN** (`S`). The last confirmed pick in each leg counts. A leg with no sealed pick scores as WAIT when revealed.
3. At midpoint, the host requests a MagicBlock twist once Pyth publishes an update at or after the leg ends. The program verifies that price, and the callback starts the second leg. The rule either doubles second-leg points, reverses them, or counts only the second leg.
4. Once the host confirms the closing Pyth checkpoint, each player reveals from the same browser profile used to seal their moves. Finalize the match and claim the **0.002 devnet SOL** pot from the winning wallet. Ties return both stakes. If only one player reveals before the deadline, that player wins. If neither reveals or the duel expires before the reveal phase, refunds become available.

The **How to play** icon opens the rules and devnet costs. Use the **Join with an invite** icon if you already have a room link.

## Practice

Play a **60-second round** or a **20-second quick round** against three bots with a simulated chart and no wallet required. **Practice with live twist** uses a real MagicBlock callback with a simulated market and opponents. That option requires devnet SOL for room rent and transaction fees.

## Verified match

Two fresh devnet wallets completed the featured duel. The program verified all three SOL/USD checkpoints onchain. MagicBlock drew **2× Second Leg**, and the final scores were **−8 bps** for the host and **+8 bps** for the rival. The rival claimed **0.002 devnet SOL**.

- **Network** · Solana devnet
- **Program ID** · `3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`
- **MagicBlock integration** · Base Solana devnet VRF. The callback sets the second-leg scoring rule for this duel.

| Evidence | Solana Explorer |
| --- | --- |
| Deployed program | [Dark Pool Royale on devnet](https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet) |
| Opening Pyth checkpoint | [$58.847977](https://explorer.solana.com/tx/2A3UMyxtPhaf138EtxZczUJ1hMfoXdZCstTVEasrvN7JiyZLfMKuwsagZDVdJ86iyH11xBvVKQmZkk6vnq9L5qXg?cluster=devnet) |
| Midpoint Pyth checkpoint and VRF request | [$58.862271](https://explorer.solana.com/tx/4cpGtdpB3qwQHaiWRkzQNmirRzxMDK6LN6qGEqMj5EnbJgJn4jKeFauGWBsnz5wM8mzAFHaW9g4Gfv5Ctf7dDWvD?cluster=devnet) |
| MagicBlock randomness | [VRF callback](https://explorer.solana.com/tx/4SX5r3sZztgXJ5xUYdge45BtBBqEVV5r248iagiHg3zYVtHuTnxKkXeeWSxPzZotV5bnhSSohH8JfuEGfYXsZ5J1?cluster=devnet) |
| Closing Pyth checkpoint | [$58.829326](https://explorer.solana.com/tx/2AAJGBa6tcWEc9Tdy4SMHYh7w5Sx6k4uyHoKsfqV6BugSyfMDZr6nawUqqwrDj8CnuqE1zrZtzapDcRukWW5J6W2?cluster=devnet) |
| Final scores | [Settlement transaction](https://explorer.solana.com/tx/3fDMqg6Ww5ee2f93uvzwxbKUnZuPWW4MSdWhf1URbjiccNPbN3R7SvZH3f5LhTsANhWsUm8Wws5ai1xhc5WYfpX?cluster=devnet) |
| Winner’s payout | [Rival claim](https://explorer.solana.com/tx/3e7Mkkd5o1iqAq7MJvkBrLwBTEg7kM7C7Hmc3NTmAC5wR33W4dfZX9CurHKYqJXZ9VUwTz9ZKi93CNXsK1utMfuL?cluster=devnet) |

The [public evidence JSON](./docs/demo/devnet-proof.json) lists the program, room, checkpoints, and transaction signatures. From the repository root, run the verifier with Node.js 20 or later. It reads finalized devnet transactions and checks the Pyth checkpoint logs, MagicBlock callback, settlement, and winner's balance change.

```bash
node scripts/verify-demo.mjs
```

## How it works

- **Sealed moves.** The browser stores each move and its random salt locally and submits a commitment to Solana. At reveal, the program checks the submitted move and salt against the confirmed commitment.
- **Prices and scoring.** The chart streams SOL/USD from MagicBlock’s Pyth Lazer feed. For scoring, the program reads the canonical Pyth SOL/USD receiver account on Solana devnet. It checks the account address, receiver ownership, feed ID, full verification, freshness, and confidence before recording each checkpoint. Midpoint and close require a publish time at or after the relevant leg deadline. The host chooses when to advance within the grace period, and the program uses the eligible quote then present onchain.
- **Randomness and settlement.** A scoped MagicBlock VRF callback updates the duel’s scoring rule. The Solana program holds the stakes, computes the final scores, and makes the payout or refunds available to claim.

## Run locally

Serve the static frontend from the repository root, then open [localhost:3000](http://localhost:3000).

```bash
python -m http.server 3000 --directory app
```

| Path | Purpose |
| --- | --- |
| [`app/duel.html`](./app/duel.html) and [`app/duel.mjs`](./app/duel.mjs) | Live arena, invite rooms, and match results |
| [`app/duel-client.mjs`](./app/duel-client.mjs) | Solana instructions, duel account decoding, and price feed |
| [`app/practice.html`](./app/practice.html) and [`app/practice-game.js`](./app/practice-game.js) | Solo practice interface and simulation |
| [`app/duel.css`](./app/duel.css), [`app/practice.css`](./app/practice.css), and [`app/dungeon-icons.svg`](./app/dungeon-icons.svg) | Shared dungeon styling, practice layout, and pixel icons |
| [`programs/dark_pool_royale/src/duel.rs`](./programs/dark_pool_royale/src/duel.rs) | Rust/Anchor duel state, scoring, and escrow |

[MIT License](./LICENSE) · [Security policy](./SECURITY.md) · [Code of conduct](./CODE_OF_CONDUCT.md)
