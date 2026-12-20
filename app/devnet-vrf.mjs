export const PROGRAM_ID = "3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8";
export const DEVNET_RPC = "https://api.devnet.solana.com";
export const DEMO_SECONDS = 60;
export const DEMO_GUEST_FUNDING = 5_000_000;

const VRF_PROGRAM = "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz";
const VRF_QUEUE = "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh";
const TWISTS = [null, "DoublePnl", "InvertScoring", "DoubleCut"];
const encoder = new TextEncoder();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function discriminator(namespace, name) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(`${namespace}:${name}`));
  return new Uint8Array(hash, 0, 8);
}

function encodeU64(value) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true);
  return bytes;
}

export function createVrfClient(web3, connection) {
  const { PublicKey, TransactionInstruction, SystemProgram, SYSVAR_SLOT_HASHES_PUBKEY } = web3;
  const programId = new PublicKey(PROGRAM_ID);
  const vrfProgram = new PublicKey(VRF_PROGRAM);
  const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  const identity = encoder.encode("identity");
  const callbackSigner = PublicKey.findProgramAddressSync([identity, programId.toBytes()], vrfProgram)[0];
  const meta = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
  const system = meta(SystemProgram.programId);

  async function instruction(name, keys, ...args) {
    const prefix = await discriminator("global", name);
    return new TransactionInstruction({ programId, keys, data: Uint8Array.from([...prefix, ...args.flatMap((arg) => [...arg])]) });
  }

  async function setup(host, guest, price) {
    const roomId = crypto.getRandomValues(new Uint8Array(8));
    const room = pda(encoder.encode("room"), host.toBytes(), roomId);
    const vault = pda(encoder.encode("vault"), room.toBytes());
    const join = (player) => instruction("join_room", [
      meta(player, true, true), meta(room, true), meta(vault, true),
      meta(pda(encoder.encode("player"), room.toBytes(), player.toBytes()), true), system,
    ], player.toBytes());
    const create = await instruction("create_room", [meta(host, true, true), meta(room, true), meta(vault, true), system],
      roomId, encodeU64(0), encodeU64(DEMO_SECONDS), encodeU64(Math.round(price * 1e6)));
    // The temporary guest pays the player account rent and MagicBlock permission prefunding.
    const fund = SystemProgram.transfer({ fromPubkey: host, toPubkey: guest, lamports: DEMO_GUEST_FUNDING });
    const start = await instruction("start_round", [meta(host, false, true), meta(room, true)]);
    return { room, instructions: [create, fund, await join(host), await join(guest), start] };
  }

  function request(payer, room) {
    return instruction("request_vrf_twist", [meta(payer, true, true), meta(room),
      meta(new PublicKey(VRF_QUEUE), true), meta(pda(identity)), meta(vrfProgram),
      meta(SYSVAR_SLOT_HASHES_PUBKEY), system], crypto.getRandomValues(new Uint8Array(1)));
  }

  async function readRoom(room) {
    const account = await connection.getAccountInfo(room, "confirmed");
    const prefix = await discriminator("account", "Room");
    if (!account?.owner.equals(programId) || account.data.length < 102 ||
        !prefix.every((byte, i) => byte === account.data[i])) throw new Error("Devnet room data unavailable.");

    // Borsh offsets in state.rs, including the Anchor account discriminator.
    const data = new DataView(account.data.buffer, account.data.byteOffset, account.data.byteLength);
    return {
      start: Number(data.getBigInt64(75, true)),
      end: Number(data.getBigInt64(83, true)),
      twist: data.getUint8(101) === 1 ? TWISTS[data.getUint8(100)] : null,
    };
  }

  async function waitForMidpoint(room) {
    const { start, end } = await readRoom(room);
    const midpoint = start + Math.floor((end - start) / 2);
    const deadline = Date.now() + DEMO_SECONDS * 1000;
    while (Date.now() < deadline) {
      if ((await connection.getBlockTime(await connection.getSlot("confirmed"))) >= midpoint) return;
      await sleep(1500);
    }
    throw new Error("Devnet did not reach the round midpoint in time.");
  }

  async function waitForCallback(room, onTwist, timeoutMs = 75_000) {
    const deadline = Date.now() + timeoutMs;
    let twist;
    while (Date.now() < deadline) {
      if (!twist) {
        twist = (await readRoom(room)).twist;
        if (twist) onTwist(twist);
      }
      if (twist) {
        const signatures = await connection.getSignaturesForAddress(room, { limit: 6 }, "confirmed");
        for (const { signature, err } of signatures) {
          if (err) continue;
          const tx = await connection.getParsedTransaction(signature, {
            commitment: "confirmed", maxSupportedTransactionVersion: 0,
          });
          if (!tx?.meta || tx.meta.err) continue;
          const outer = tx.transaction.message.instructions;
          const callback = tx.meta.innerInstructions?.some(({ index, instructions }) =>
            outer[index]?.programId.equals(vrfProgram) && instructions.some((ix) =>
              ix.programId.equals(programId) && ix.accounts?.[0]?.equals(callbackSigner) && ix.accounts?.[1]?.equals(room)));
          if (callback) return { twist, signature };
        }
      }
      await sleep(2000);
    }
    throw new Error("No verified callback transaction found yet. Check the devnet room in Explorer.");
  }

  return { setup, request, readRoom, waitForMidpoint, waitForCallback };
}
