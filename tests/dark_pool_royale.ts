import * as anchor from "@coral-xyz/anchor";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { expect } from "chai";

describe("dark-pool-royale (devnet E2E scaffold)", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.DarkPoolRoyale as anchor.Program;
  const host = provider.wallet as anchor.Wallet;
  const player2 = Keypair.generate();
  const sessionKey1 = Keypair.generate();
  const sessionKey2 = Keypair.generate();

  const roomId = new anchor.BN(Math.floor(Date.now() / 1000));
  const buyIn = new anchor.BN(0.05 * LAMPORTS_PER_SOL);
  const durationSecs = new anchor.BN(60);
  const initialPrice = new anchor.BN(145_000_000); // $145.000000

  let roomPda: PublicKey;
  let vaultPda: PublicKey;
  let p1StatePda: PublicKey;
  let p2StatePda: PublicKey;

  before(async () => {
    const sig = await provider.connection.requestAirdrop(
      player2.publicKey,
      LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(sig);

    [roomPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("room"),
        host.publicKey.toBuffer(),
        roomId.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );
    [vaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), roomPda.toBuffer()],
      program.programId
    );
    [p1StatePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("player"), roomPda.toBuffer(), host.publicKey.toBuffer()],
      program.programId
    );
    [p2StatePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("player"), roomPda.toBuffer(), player2.publicKey.toBuffer()],
      program.programId
    );
  });

  it("creates room, joins 2 players (pre-funding ER permission rent), trades, and updates price", async () => {
    await program.methods
      .createRoom(roomId, buyIn, durationSecs, initialPrice)
      .accounts({ host: host.publicKey, room: roomPda, vault: vaultPda })
      .rpc();

    await program.methods
      .joinRoom(sessionKey1.publicKey)
      .accounts({
        player: host.publicKey,
        room: roomPda,
        vault: vaultPda,
        playerState: p1StatePda,
      })
      .rpc();

    await program.methods
      .joinRoom(sessionKey2.publicKey)
      .accounts({
        player: player2.publicKey,
        room: roomPda,
        vault: vaultPda,
        playerState: p2StatePda,
      })
      .signers([player2])
      .rpc();

    await program.methods
      .startRound()
      .accounts({ host: host.publicKey, room: roomPda })
      .rpc();

    // Zero-popup trades via session keys
    await program.methods
      .setPosition({ long: {} })
      .accounts({
        signer: sessionKey1.publicKey,
        room: roomPda,
        playerState: p1StatePda,
      })
      .signers([sessionKey1])
      .rpc();

    await program.methods
      .setPosition({ short: {} })
      .accounts({
        signer: sessionKey2.publicKey,
        room: roomPda,
        playerState: p2StatePda,
      })
      .signers([sessionKey2])
      .rpc();

    // Price moves up -> Long beats Short
    await program.methods
      .updatePrice(new anchor.BN(149_000_000))
      .accounts({ updater: host.publicKey, room: roomPda })
      .rpc();

    const room = await (program.account as any).room.fetch(roomPda);
    expect(room.currentPrice.toNumber()).to.equal(149_000_000);
    expect(room.playerCount).to.equal(2);
  });

  // Note: init_player_permission / set_player_privacy / close_player_permission run inside
  // the MagicBlock TEE Ephemeral Rollup after delegate_player_state.
  // request_vrf_twist triggers the MagicBlock VRF oracle callback into apply_vrf_twist
  // (gated by VRF_PROGRAM_IDENTITY).
});
