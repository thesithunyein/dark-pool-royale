# Security Policy

## Scope & Network Status

Dark Pool Royale is a hackathon MVP deployed strictly on **Solana Devnet**:

- **Program ID:** `3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8`
- **Status:** Not yet audited by a third-party security firm. Do **not** deploy with real user funds on mainnet without a formal smart contract audit.

## Onchain Security Controls

- **Ephemeral Permission Privacy:** Player moves are sealed mid-round via MagicBlock Ephemeral Permissions (`CreateEphemeralPermissionCpi`, `UpdateEphemeralPermissionCpi`, `CloseEphemeralPermissionCpi`).
- **Cross-Read Protection:** Unauthorized reads of a rival's sealed position fail onchain with `CrossReadDenied` (`6013`).
- **VRF Signer Verification:** `apply_vrf_twist` enforces `VRF_PROGRAM_IDENTITY` signer validation so only verified MagicBlock VRF callbacks can trigger a mid-round twist.
- **PDA Escrow Isolation:** Room funds are held in program-derived accounts and distributed solely through `claim_payout` after `settle_round`.

## Reporting a Vulnerability

Please report suspected smart contract or frontend vulnerabilities privately to the repository maintainer via GitHub Security Advisories before opening a public issue.
