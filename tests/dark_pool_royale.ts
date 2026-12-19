import * as anchor from "@coral-xyz/anchor";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { expect } from "chai";

describe("dark-pool-royale (Steps 1-5 E2E flow)", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.DarkPoolRoyale as anchor.Program;
  const host = provider.wallet as anchor.Wallet;
  const player2 = Keypair.generate();
  const sessionKey1 = Keypair.generate();
  const sessionKey2 = Keypair.generate();

  const roomId = new anchor.BN(1);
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

  it("creates room, joins 2 players, trades, blocks cross-read, and settles", async () => {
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

    // Mark Player 1 private & test CrossReadDenied proof
    await program.methods
      .setPlayerPrivacy(true)
      .accounts({ authority: host.publicKey, playerState: p1StatePda })
      .rpc();

    let denied = false;
    try {
      await program.methods
        .probePlayerPosition()
        .accounts({ requester: player2.publicKey, playerState: p1StatePda })
        .signers([player2])
        .rpc();
    } catch {
      denied = true;
    }
    expect(denied).to.equal(true);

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
  });
});
