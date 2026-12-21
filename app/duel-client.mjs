import { PROGRAM_ID } from "./devnet-vrf.mjs";

export const STAKE_SOL = 0.001;
export const PHASE = Object.freeze({ LOBBY: 0, FIRST: 1, VRF: 2, SECOND: 3, REVEAL: 4, SETTLED: 5, REFUNDED: 6 });
export const MOVES = ["WAIT", "UP", "DOWN"];
export const TWISTS = [null, "2× Second Leg", "Reverse Scoring", "Clutch Leg"];
export const TWIST_RULES = [null, "Second-leg points count double.", "Second-leg gains become losses and losses become gains.", "Only second-leg points decide the match."];
const QUEUE = "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh";
const VRF = "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz";
const PRICE_RPC = "https://devnet.magicblock.app";
const SOL_PRICE_ACCOUNT = "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu";
const PRICE_PROGRAM = "PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd";
const PRICE_HEADER = Uint8Array.of(0xea, 0xa1, 0x0e, 0x24, 0xac, 0xef, 0x0f, 0xe8);
export const CHECKPOINT_ACCOUNT = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE";
const PYTH_RECEIVER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const SOL_FEED_ID = Uint8Array.from("ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d".match(/../g), (pair) => parseInt(pair, 16));
const CHECKPOINT_HEADER = Uint8Array.of(0x22, 0xf1, 0x23, 0x63, 0x9d, 0x7e, 0xf4, 0xcd);
export const CHECKPOINT_MAX_AGE = 75;
const encoder = new TextEncoder();
const zero = new Uint8Array(32);

export function sameBytes(a, b) {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function bytes(...chunks) {
  return Uint8Array.from(chunks.flatMap((chunk) => [...chunk]));
}

async function hash(input) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", input));
}

async function discriminator(prefix, name) {
  return (await hash(encoder.encode(`${prefix}:${name}`))).slice(0, 8);
}

export async function getPrice() {
  const response = await fetch(PRICE_RPC, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [SOL_PRICE_ACCOUNT, { encoding: "base64", commitment: "confirmed" }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("The Pyth feed is unavailable. Try again in a moment.");
  const { result } = await response.json();
  if (result?.value?.owner !== PRICE_PROGRAM || !result.value.data?.[0]) throw new Error("The Pyth price account is unavailable.");
  const raw = Uint8Array.from(atob(result.value.data[0]), (character) => character.charCodeAt(0));
  if (raw.length < 141 || !sameBytes(raw.slice(0, 8), PRICE_HEADER) || raw[40] !== 1) throw new Error("The Pyth price account layout changed.");
  const data = new DataView(raw.buffer);
  const exponent = data.getInt32(89, true);
  if (exponent < 0 || exponent > 18) throw new Error("The Pyth price scale is invalid.");
  const price = Number(data.getBigInt64(73, true)) / 10 ** exponent;
  const time = Number(data.getBigInt64(133, true)) / 1000;
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(time) || Math.abs(Date.now() / 1000 - time) > 30) {
    throw new Error("The Pyth quote is stale or unavailable.");
  }
  return { price, time };
}

export async function sealedMove(duel, player, leg, move, salt = crypto.getRandomValues(new Uint8Array(32))) {
  const commitment = await hash(bytes(encoder.encode("dark-pool-duel-v1"), duel.toBytes(), player.toBytes(), [leg, move], salt));
  return { move, salt: [...salt], commitment: [...commitment] };
}

export function createDuelClient(web3, connection) {
  const { PublicKey, SystemProgram, TransactionInstruction, SYSVAR_SLOT_HASHES_PUBKEY } = web3;
  const programId = new PublicKey(PROGRAM_ID);
  const vrf = new PublicKey(VRF);
  const identity = encoder.encode("identity");
  const scopedSigner = PublicKey.findProgramAddressSync([identity, programId.toBytes()], vrf)[0];
  const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  const key = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
  const actorKeys = (actor, duel) => [key(actor, true, true), key(duel, true)];
  const system = key(SystemProgram.programId);
  const checkpointAccount = new PublicKey(CHECKPOINT_ACCOUNT);
  const checkpoint = key(checkpointAccount);
  const receiver = new PublicKey(PYTH_RECEIVER);
  const proofTransactions = new Map();

  async function ix(name, keys, ...args) {
    return new TransactionInstruction({ programId, keys, data: bytes(await discriminator("global", name), ...args) });
  }

  async function create(actor) {
    const id = crypto.getRandomValues(new Uint8Array(8));
    const duel = pda(encoder.encode("duel"), actor.toBytes(), id);
    return { duel, instruction: await ix("create_duel", [...actorKeys(actor, duel), system], id) };
  }

  function request(actor, duel) {
    return ix("request_duel_twist", [
      ...actorKeys(actor, duel), checkpoint, key(new PublicKey(QUEUE), true), key(pda(identity)), key(vrf),
      key(SYSVAR_SLOT_HASHES_PUBKEY), system,
    ]);
  }

  async function checkpointQuote() {
    const account = await connection.getAccountInfo(checkpointAccount, "confirmed");
    const raw = account?.data;
    if (!account?.owner.equals(receiver) || raw.length < 101 ||
        !sameBytes(raw.slice(0, 8), CHECKPOINT_HEADER) || raw[40] !== 1 ||
        !sameBytes(raw.slice(41, 73), SOL_FEED_ID)) throw new Error("Verified Pyth SOL/USD feed unavailable.");
    // The fully verified PriceUpdateV2 message follows the 32-byte authority and single-byte verification tag.
    const data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const price = data.getBigInt64(73, true);
    const confidence = data.getBigUint64(81, true);
    const exponent = data.getInt32(89, true);
    const time = Number(data.getBigInt64(93, true));
    if (price <= 0n || confidence * 100n > price || exponent < -18 || exponent > 6) throw new Error("Pyth price is outside checkpoint limits.");
    const shift = exponent + 6;
    const factor = 10n ** BigInt(Math.abs(shift));
    const micros = shift >= 0 ? price * factor : price / factor;
    if (micros < 1_000_000n || micros > 10_000_000_000n) throw new Error("Pyth price is outside checkpoint limits.");
    return { price: Number(micros) / 1e6, time };
  }

  async function read(duel) {
    const account = await connection.getAccountInfo(duel, "confirmed");
    const prefix = await discriminator("account", "Duel");
    if (!account?.owner.equals(programId) || account.data.length < 274 || !sameBytes(account.data.slice(0, 8), prefix)) {
      throw new Error("This invite does not point to a Dark Pool Royale devnet duel.");
    }
    const data = new DataView(account.data.buffer, account.data.byteOffset, account.data.byteLength);
    let offset = 8;
    const take = (count) => {
      const value = account.data.slice(offset, offset + count);
      offset += count;
      return value;
    };
    const signed = () => {
      const value = Number(data.getBigInt64(offset, true));
      offset += 8;
      return value;
    };
    const players = [0, 1].map(() => new PublicKey(take(32)));
    const deadline = signed();
    const prices = [signed(), signed(), signed()].map((price) => price / 1e6);
    const commitments = [0, 1].map(() => [take(32), take(32)]);
    const hasMove = commitments.map((legs) => legs.map((commitment) => !sameBytes(commitment, zero)));
    const moves = [take(2), take(2)];
    const scores = [signed(), signed()];
    const payouts = [signed(), signed()];
    const revealed = [...take(2)].map(Boolean);
    const claimed = [...take(2)].map(Boolean);
    const [phase, twist] = take(2);
    return { players, deadline, prices, commitments, hasMove, moves, scores, payouts, revealed, claimed, phase, twist };
  }

  async function findProof(duel, kind) {
    const instructions = { vrf: "ApplyDuelTwist", settle: "ResolveDuel", claim: "ClaimDuel" };
    const label = instructions[kind];
    const signatures = await connection.getSignaturesForAddress(duel, { limit: 24 }, "confirmed");
    for (const { signature, err } of signatures) {
      if (err) continue;
      let tx = proofTransactions.get(signature);
      if (!tx) {
        tx = await connection.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        if (tx) proofTransactions.set(signature, tx);
      }
      if (!tx?.meta || tx.meta.err || !tx.meta.logMessages?.includes(`Program log: Instruction: ${label}`)) continue;
      const outer = tx.transaction.message.instructions;
      if (kind === "vrf") {
        const verified = tx.meta.innerInstructions?.some(({ index, instructions: inner }) =>
          outer[index]?.programId.equals(vrf) && inner.some((call) => call.programId.equals(programId) &&
            call.accounts?.[0]?.equals(scopedSigner) && call.accounts?.[1]?.equals(duel)));
        if (verified) return signature;
      } else if (outer.some((call) => call.programId.equals(programId) && call.accounts?.[1]?.equals(duel))) {
        return signature;
      }
    }
    return null;
  }

  const action = (name, actor, duel, ...args) => ix(name, actorKeys(actor, duel), ...args);
  return {
    create, request, read, findProof, checkpointQuote,
    join: (actor, duel) => ix("join_duel", [...actorKeys(actor, duel), system]),
    start: (actor, duel) => ix("start_duel", [...actorKeys(actor, duel), checkpoint]),
    lock: (actor, duel, leg, commitment) => action("lock_duel_move", actor, duel, [leg], commitment),
    finish: (actor, duel) => ix("finish_duel", [...actorKeys(actor, duel), checkpoint]),
    reveal: (actor, duel, moves) => action("reveal_duel", actor, duel, moves.map(({ move }) => move), ...moves.map(({ salt }) => salt)),
    resolve: (actor, duel) => action("resolve_duel", actor, duel),
    claim: (actor, duel) => action("claim_duel", actor, duel),
  };
}
