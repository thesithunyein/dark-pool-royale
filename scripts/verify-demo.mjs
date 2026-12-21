import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHECKPOINT_ACCOUNT, PHASE, TWISTS } from "../app/duel-client.mjs";
import { DEVNET_RPC, PROGRAM_ID } from "../app/devnet-vrf.mjs";

const proof = JSON.parse(readFileSync(new URL("../docs/demo/devnet-proof.json", import.meta.url), "utf8"));
const endpoint = process.env.SOLANA_DEVNET_RPC || DEVNET_RPC;
const commitment = "finalized";

async function rpc(method, params) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  assert.ok(response.ok, `${method} failed with HTTP ${response.status}`);
  const payload = await response.json();
  assert.ok(!payload.error, `${method} failed: ${payload.error?.message}`);
  return payload.result;
}

async function transaction(signature) {
  const result = await rpc("getTransaction", [signature, {
    commitment, encoding: "jsonParsed", maxSupportedTransactionVersion: 0,
  }]);
  assert.ok(result?.meta, `Finalized transaction unavailable: ${signature}`);
  assert.equal(result.meta.err, null, `Transaction failed: ${signature}`);
  return result;
}

function invokesDuel(ix) {
  return ix?.programId === PROGRAM_ID && ix.accounts?.[1] === proof.room;
}

function checkInstruction(tx, label) {
  assert.ok(tx.transaction.message.instructions.some(invokesDuel), `Missing duel instruction: ${label}`);
  assert.ok(tx.meta.logMessages.includes(`Program log: Instruction: ${label}`), `Missing ${label} log`);
}

assert.equal(proof.program, PROGRAM_ID);
const accounts = await rpc("getMultipleAccounts", [[PROGRAM_ID, proof.room], { commitment, encoding: "base64" }]);
const [program, room] = accounts.value;
assert.equal(program?.executable, true, "Dark Pool Royale program is not executable");
assert.equal(room?.owner, PROGRAM_ID, "Verified room is not owned by the deployed program");
const duel = Buffer.from(room.data[0], "base64");
// Byte offsets follow the Anchor Duel layout in programs/dark_pool_royale/src/duel.rs.
assert.equal(duel[272], PHASE.SETTLED, "Duel is not settled");
assert.equal(TWISTS[duel[273]], proof.vrf.twist, "Saved twist does not match the demo");
assert.deepEqual([duel.readBigInt64LE(236), duel.readBigInt64LE(244)],
  [BigInt(proof.settlement.scoresBps.host), BigInt(proof.settlement.scoresBps.rival)], "Saved scores do not match");

const [open, mid, close, callback, settlement, payout] = await Promise.all([
  ...proof.checkpoints.map(({ signature }) => transaction(signature)),
  transaction(proof.vrf.signature),
  transaction(proof.settlement.signature),
  transaction(proof.payout.signature),
]);

const checkpointTransactions = [open, mid, close];
for (const [index, { stage, priceUsdMicros, publishTime }] of proof.checkpoints.entries()) {
  const tx = checkpointTransactions[index];
  assert.ok(tx.transaction.message.instructions.some((ix) => invokesDuel(ix) && ix.accounts[2] === CHECKPOINT_ACCOUNT),
    `Pyth feed account missing for ${stage}`);
  assert.ok(tx.meta.logMessages.includes(
    `Program log: Verified Pyth SOL/USD checkpoint ${index}: price_e6=${priceUsdMicros}, publish_time=${publishTime}`
  ), `Pyth price or publish time mismatch for ${stage}`);
  assert.equal(duel.readBigUInt64LE(80 + 8 * index), BigInt(priceUsdMicros), `Saved price mismatch for ${stage}`);
}

const invokesVrf = (ix) => ix?.programId === proof.vrf.program;
assert.ok(mid.meta.innerInstructions.some(({ instructions }) => instructions.some(invokesVrf)), "Midpoint did not invoke MagicBlock VRF");
assert.ok(callback.meta.innerInstructions.some(({ index, instructions }) =>
  invokesVrf(callback.transaction.message.instructions[index]) && instructions.some(invokesDuel)
), "MagicBlock VRF did not call the duel program for this room");
assert.ok(callback.meta.logMessages.includes("Program log: Instruction: ApplyDuelTwist"));
checkInstruction(settlement, "ResolveDuel");
checkInstruction(payout, "ClaimDuel");

const payoutKeys = payout.transaction.message.accountKeys;
const winnerIndex = payoutKeys.findIndex(({ pubkey }) => pubkey === proof.payout.winner);
const roomIndex = payoutKeys.findIndex(({ pubkey }) => pubkey === proof.room);
assert.ok(winnerIndex >= 0 && roomIndex >= 0, "Winner or room is absent from the claim");
assert.equal(payoutKeys[winnerIndex].signer, true, "Winner did not sign the claim");
const { fee, preBalances, postBalances } = payout.meta;
assert.equal(preBalances[roomIndex] - postBalances[roomIndex], proof.payout.lamports, "Room balance did not fund the payout");
assert.equal(postBalances[winnerIndex] - preBalances[winnerIndex] + (winnerIndex === 0 ? fee : 0),
  proof.payout.lamports, "Winner received a different payout");

console.log(`Verified on Solana devnet: 3 finalized Pyth checkpoints, the MagicBlock VRF callback, settlement, and a ${proof.payout.lamports} lamport payout.`);
