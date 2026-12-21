<p align="center">
  <a href="https://dark-pool-royale.vercel.app/"><img src="./app/dark-pool-royale-logo.webp" alt="Dark Pool Royale" width="350" /></a>
</p>

# Dark Pool Royale

A two-player trading arcade game on Solana devnet. Follow the SOL/USD chart, seal a direction, and adapt when MagicBlock VRF changes the scoring rule for the second leg.

[Play the arena](https://dark-pool-royale.vercel.app/) · [Practice solo](https://dark-pool-royale.vercel.app/practice.html) · [Watch a settled match](https://dark-pool-royale.vercel.app/duel.html?room=FkUpxS86kmfUTxm5bmxGKZvD7k3AtiX5VQP17nu5GP1u)

## Play a duel

1. Connect a wallet with devnet SOL, create a room, and share the invite. Your opponent can open the link directly or paste it using the chain-link icon. Each player deposits **0.001 devnet SOL**. The host also pays room rent, and both wallets pay transaction fees.
2. Play two **30-second legs**. Pick **UP** (`L`), **WAIT** (`F`), or **DOWN** (`S`). The last confirmed pick in each leg counts. A leg with no sealed pick scores as WAIT when revealed.
3. At midpoint, the host posts the price checkpoint and requests a MagicBlock twist. The callback starts the second leg. The rule either doubles second-leg points, reverses them, or counts only the second leg.
4. After the host posts the closing price, each player reveals from the same browser profile used to seal their moves. Finalize the match and claim the **0.002 devnet SOL** pot from the winning wallet. Ties return both stakes. If only one player reveals before the deadline, that player wins. If neither reveals or the duel expires before the reveal phase, refunds become available.

The **?** icon opens the game rules and devnet costs in the arena.

## Practice

Play a **60-second round** or a **20-second quick round** against three bots with a simulated chart and no buy-in. **Practice with live twist** keeps the simulated game and uses a real MagicBlock callback for the midpoint. That option requires a wallet with devnet SOL for room rent and transaction fees.

## Verified match

The featured duel drew **Reverse Scoring**. The host switched from UP to DOWN, won **+12 to −12 bps**, and claimed **0.002 devnet SOL**. The featured result page reads the duel state onchain and provides the finalized proof links.

| Evidence | Solana Explorer |
| --- | --- |
| Deployed program | [Dark Pool Royale on devnet](https://explorer.solana.com/address/3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8?cluster=devnet) |
| Randomness | [MagicBlock VRF callback](https://explorer.solana.com/tx/4NMLq5ZNZfSwhXFb4QvPBMRqEPJfbKCAQRyNQ3a9HgzLUgzbbSdPnNDdmwyBnqkFoux31yHH2r3bjva666VGxXEG?cluster=devnet) |
| Final scores | [Settlement transaction](https://explorer.solana.com/tx/4WPQzX8ZesZw62MFEhyuBqAyDpnE19yj6pNgoa2z66wPdojaGpfRo8Au7qeFxJGPPmCBKYMRdS9wGg88qxrSkjLd?cluster=devnet) |
| Winner’s claim | [0.002 devnet SOL payout](https://explorer.solana.com/tx/3aEWhVwtnQH9yGfSTECPRtUDJveZVdmnVmPSkHEhn7uY2E5ZxqbEJt6d49REg9vhwGeRuhxtX9HxXp1cTaKTndfv?cluster=devnet) |

## How it works

- **Sealed moves.** The browser stores each move and its random salt locally and submits a commitment to Solana. At reveal, the program checks the submitted move and salt against the confirmed commitment.
- **Prices and scoring.** The chart reads SOL/USD from MagicBlock’s Pyth Lazer feed. The host submits the opening, midpoint, and closing prices, and the program scores from those three checkpoints. The submitted checkpoint values are trusted inputs for this devnet match.
- **Randomness and settlement.** A scoped MagicBlock VRF callback updates the duel’s scoring rule. The Solana program holds the stakes, computes the final scores, and makes the payout or refunds available to claim.

## Run locally

Serve the static frontend from the repository root, then open `http://localhost:3000`.

```bash
python -m http.server 3000 --directory app
```

| Path | Purpose |
| --- | --- |
| [`app/duel.html`](./app/duel.html) and [`app/duel.mjs`](./app/duel.mjs) | Live arena, invite rooms, and match results |
| [`app/duel-client.mjs`](./app/duel-client.mjs) | Solana instructions, duel account decoding, and price feed |
| [`app/practice.html`](./app/practice.html) and [`app/practice-game.js`](./app/practice-game.js) | Solo practice interface and simulation |
| [`programs/dark_pool_royale/src/duel.rs`](./programs/dark_pool_royale/src/duel.rs) | Rust/Anchor duel state, scoring, and escrow |

[MIT License](./LICENSE) · [Security policy](./SECURITY.md) · [Code of conduct](./CODE_OF_CONDUCT.md)
