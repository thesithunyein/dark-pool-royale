import { DEVNET_RPC } from "./devnet-vrf.mjs";
import { createDuelClient, getPrice, MOVES, PHASE, sameBytes, sealedMove, STAKE_SOL, TWISTS, TWIST_RULES } from "./duel-client.mjs";

if (!window.solanaWeb3 && document.readyState !== "complete") {
  await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
}

const $ = (id) => document.getElementById(id);
const web3 = window.solanaWeb3;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const chart = $("chart");
const history = [];
const proofs = {};
const names = ["Host", "Rival"];
const emptySalt = Array(32).fill(0);
let room, duel, wallet, provider, connection, client;
let busy = false, refreshing = false, readingProofs = false, chainOffset = 0, renderedActions = "";
let latestQuote = null;

function say(text) { $("status").textContent = text; }
function short(address) { const text = address.toBase58(); return `${text.slice(0, 4)}…${text.slice(-4)}`; }
function sol(lamports) { return `${(lamports / 1e9).toFixed(3)} devnet SOL`; }
function addressLink(address) { return `https://explorer.solana.com/address/${address}?cluster=devnet`; }
function txLink(signature) { return `https://explorer.solana.com/tx/${signature}?cluster=devnet`; }
function seat() { return wallet && duel ? duel.players.findIndex((player) => player.equals(wallet)) : -1; }
function storageKey(leg) { return `dpr:${room.toBase58()}:${wallet.toBase58()}:${leg}`; }
function localMoves(leg) { return JSON.parse(localStorage.getItem(storageKey(leg)) || "[]"); }

function setRoom(next) {
  room = next;
  const url = new URL(location.href);
  url.searchParams.set("room", next.toBase58());
  window.history.replaceState(null, "", url);
  $("inviteLink").value = url.href;
  $("invite").hidden = false;
  $("newDuel").hidden = false;
}

function walletProvider() {
  return window.phantom?.solana || window.solflare || window.backpack?.solana || window.solana;
}

async function connect() {
  provider = walletProvider();
  if (!provider) throw new Error("Open this page in a browser with a Solana wallet funded on devnet.");
  const result = await provider.connect();
  wallet = new web3.PublicKey(result?.publicKey || provider.publicKey);
  $("wallet").textContent = short(wallet);
}

async function submit(instruction) {
  const block = await connection.getLatestBlockhash("confirmed");
  const tx = new web3.Transaction({ feePayer: wallet, recentBlockhash: block.blockhash }).add(instruction);
  const signed = await provider.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());
  const confirmation = await connection.confirmTransaction({ ...block, signature }, "confirmed");
  if (confirmation.value.err) throw new Error(`The devnet transaction failed (${signature.slice(0, 8)}…).`);
  return signature;
}

async function withAction(action, success) {
  if (busy) return;
  busy = true;
  render();
  try {
    await action();
    say(success);
    await refresh();
  } catch (error) {
    say(error?.message || "The action did not complete. Try again.");
  } finally {
    busy = false;
    render();
  }
}

async function lockMove(leg, direction) {
  const entry = await sealedMove(room, wallet, leg, direction);
  const key = storageKey(leg);
  const previous = localMoves(leg);
  const committed = previous.find((candidate) => sameBytes(candidate.commitment, duel.commitments[seat()][leg]));
  // Keep the last confirmed secret if the replacement is rejected or expires.
  localStorage.setItem(key, JSON.stringify(committed ? [entry, committed] : [entry, ...previous].slice(0, 8)));
  await submit(await client.lock(wallet, room, leg, entry.commitment));
}

async function revealMoves(player) {
  const moves = duel.commitments[player].map((commitment, leg) => {
    if (!duel.hasMove[player][leg]) return { move: 0, salt: emptySalt };
    const matching = localMoves(leg).find((entry) => sameBytes(commitment, entry.commitment));
    if (!matching) throw new Error("This browser profile does not have the secret for your last confirmed move.");
    return matching;
  });
  await submit(await client.reveal(wallet, room, moves));
}

function actionList(now, player) {
  const action = (id, label, run, done) => ({ id, label, run, done });
  const list = [];
  if (room) list.push(action("copy", "Copy invite", () => navigator.clipboard.writeText($("inviteLink").value), "Invite copied."));
  if (!wallet) return list;
  if (!room) {
    return [action("create", `Create duel · ${STAKE_SOL} SOL`, async () => {
      const next = await client.create(wallet);
      await submit(next.instruction);
      setRoom(next.duel);
    }, "Duel created. Send the invite to a second wallet.")];
  }
  if (!duel) return list;
  const { deadline, phase, players, revealed, payouts, claimed } = duel;
  const actor = wallet, address = room;
  const rivalReady = !players[1].equals(web3.PublicKey.default);
  const send = (id, label, instruction, done) => list.push(action(id, label, async () => submit(await instruction()), done));
  const withPrice = (method) => async () => client[method](actor, address, (await getPrice()).price);

  if (phase === PHASE.LOBBY && now < deadline) {
    if (player < 0 && !rivalReady) send("join", `Join · ${STAKE_SOL} SOL`, () => client.join(actor, address), "Joined. The host can now start.");
    if (player === 0 && rivalReady) send("start", "Start duel", withPrice("start"), "First leg started. Seal your position.");
    if (player === 0 && !rivalReady) send("cancel", "Cancel empty room", () => client.resolve(actor, address), "Room canceled. Claim your refund below.");
  }
  if (phase === PHASE.FIRST || phase === PHASE.SECOND) {
    const leg = phase === PHASE.FIRST ? 0 : 1;
    if (player >= 0 && now < deadline) {
      for (const index of [1, 0, 2]) {
        list.push(action(`leg-${leg}-${index}`, `Seal ${MOVES[index]}`, () => lockMove(leg, index), `${MOVES[index]} sealed on devnet.`));
      }
    }
    if (player === 0 && now >= deadline && now < deadline + 120) {
      if (leg === 0) send("vrf", "Request MagicBlock twist", withPrice("request"), "Request confirmed. Waiting for the oracle callback.");
      else send("finish", "Post closing price", withPrice("finish"), "Closing price posted. Both wallets can now reveal.");
    }
  }
  if (phase === PHASE.REVEAL && player >= 0 && !revealed[player] && now < deadline) {
    list.push(action("reveal", "Reveal my moves", () => revealMoves(player), "Your moves are public. Waiting for the other wallet.") );
  }
  if (phase === PHASE.REVEAL && (revealed.every(Boolean) || now >= deadline)) {
    send("settle", "Finalize scores", () => client.resolve(actor, address), "Match settled on devnet.");
  }
  if (((phase === PHASE.LOBBY || phase === PHASE.VRF) && now >= deadline) ||
      ((phase === PHASE.FIRST || phase === PHASE.SECOND) && now >= deadline + 120)) {
    send("refund", "Open refunds", () => client.resolve(actor, address), "Refunds are available for the joined wallets.");
  }
  if (player >= 0 && payouts[player] > 0 && !claimed[player]) {
    send("claim", `Claim ${sol(payouts[player])}`, () => client.claim(actor, address), "Payment confirmed on Solana devnet.");
  }
  return list;
}

function phaseText(now) {
  if (!duel) return ["Duel lobby", room ? "Loading the room from devnet…" : "Create a room and share the invite."];
  const { phase, deadline, players, revealed } = duel;
  switch (phase) {
    case PHASE.LOBBY: return ["Duel lobby", players[1].equals(web3.PublicKey.default) ? "Waiting for the second wallet to join." : "Both stakes are locked. The host can start."];
    case PHASE.FIRST: return now < deadline ? ["First leg", "Seal UP, WAIT, or DOWN. Only your latest confirmed move counts."] : ["Midpoint", "The host posts the midpoint price and requests the MagicBlock twist."];
    case PHASE.VRF: return ["Waiting for MagicBlock", "The verified VRF callback starts the second leg."];
    case PHASE.SECOND: return now < deadline ? ["Second leg", "The twist applies to scoring. Seal a fresh move for this leg."] : ["Market closed", "The host can post the closing checkpoint to unlock reveals."];
    case PHASE.REVEAL: return ["Reveal", revealed.every(Boolean) ? "Both moves are public. Finalize the scores to unlock payment." : "Reveal your sealed moves before the deadline."];
    case PHASE.SETTLED: return ["Duel settled", "Final scores and claims are recorded on Solana devnet."];
    default: return ["Duel refunded", "The match expired. Joined wallets can claim back their stakes."];
  }
}

function render() {
  if (!web3) return;
  const now = Math.floor(Date.now() / 1000) + chainOffset;
  const player = seat();
  const [phase, description] = phaseText(now);
  $("phase").textContent = phase;
  $("phaseDetail").textContent = description;
  const remaining = duel && duel.phase < PHASE.SETTLED ? Math.max(0, duel.deadline - now) : null;
  $("timer").textContent = remaining === null ? "—" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  $("wallet").disabled = busy;

  $("players").replaceChildren(...names.map((name, index) => {
    const line = document.createElement("div");
    const title = document.createElement("strong");
    const detail = document.createElement("span");
    line.className = "player";
    const owner = duel?.players[index];
    title.textContent = `${name}${index === player ? " (you)" : ""}${owner && !owner.equals(web3.PublicKey.default) ? ` · ${short(owner)}` : ""}`;
    detail.textContent = duel?.revealed[index] ? `${[...duel.moves[index]].map((move) => MOVES[move]).join(" → ")} · ${duel.scores[index]} bps` :
      duel?.hasMove[index].some(Boolean) ? "Move sealed" : owner && !owner.equals(web3.PublicKey.default) ? "Joined" : "Open seat";
    if (duel && index === player && !duel.revealed[index]) {
      const leg = duel.phase >= PHASE.SECOND ? 1 : 0;
      try {
        const mine = localMoves(leg).find((entry) => sameBytes(entry.commitment, duel.commitments[index][leg]));
        if (mine) detail.textContent = `${MOVES[mine.move]} sealed`;
      } catch { /* The chain still shows whether a move is sealed. */ }
    }
    line.append(title, detail);
    return line;
  }));

  $("twist").hidden = !duel?.twist;
  if (duel?.twist) {
    $("twistName").textContent = TWISTS[duel.twist];
    $("twistRule").textContent = TWIST_RULES[duel.twist];
  }
  ["openPrice", "midPrice", "endPrice"].forEach((id, index) => {
    $(id).textContent = duel?.prices[index] ? money.format(duel.prices[index]) : "—";
  });

  const actions = actionList(now, player);
  const actionKey = actions.map(({ id }) => id).join(":") + `:${busy}:${wallet || ""}`;
  if (renderedActions !== actionKey) {
    renderedActions = actionKey;
    $("actions").replaceChildren(...actions.map(({ id, label, run, done }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.disabled = busy;
      if (["copy", "cancel", "refund"].includes(id)) button.className = "secondary";
      button.onclick = () => withAction(run, done);
      return button;
    }));
  }

  $("results").hidden = !room;
  if (!room) return;
  const winner = duel?.payouts.findIndex((amount) => amount > STAKE_SOL * 1e9) ?? -1;
  $("summary").textContent = duel?.phase === PHASE.SETTLED ? winner >= 0 ? `${names[winner]} wins ${sol(duel.payouts[winner])}${duel.claimed[winner] ? " · Payment claimed" : ""}.` : "Split result · Both wallets can claim their stakes." :
    duel?.phase === PHASE.REFUNDED ? "Refunds opened on devnet." : "The callback and settlement links appear as the duel progresses.";
  const links = [["Duel account", addressLink(room)]];
  if (proofs.vrf) links.push(["Verified VRF callback", txLink(proofs.vrf)]);
  if (proofs.settle) links.push(["Settlement transaction", txLink(proofs.settle)]);
  if (proofs.claim) links.push(["Payment transaction", txLink(proofs.claim)]);
  if ($("proofs").dataset.urls !== links.map((link) => link[1]).join("|")) {
    $("proofs").dataset.urls = links.map((link) => link[1]).join("|");
    $("proofs").replaceChildren(...links.map(([label, url]) => {
      const element = document.createElement("a");
      element.textContent = label;
      element.href = url;
      element.target = "_blank";
      element.rel = "noopener";
      return element;
    }));
  }
}

async function refresh() {
  if (!room || refreshing) return;
  refreshing = true;
  try {
    duel = await client.read(room);
    if (duel.phase === PHASE.SETTLED) draw();
  }
  catch (error) { if (!duel) say(error.message); }
  finally { refreshing = false; render(); }
}

async function refreshProofs() {
  if (!duel || readingProofs) return;
  readingProofs = true;
  try {
    if (duel.twist && !proofs.vrf) proofs.vrf = await client.findProof(room, "vrf");
    if (duel.phase >= PHASE.SETTLED && !proofs.settle) proofs.settle = await client.findProof(room, "settle");
    if (duel.claimed.some(Boolean) && !proofs.claim) proofs.claim = await client.findProof(room, "claim");
  } catch { /* A later poll can recover from an RPC timeout. */ }
  finally { readingProofs = false; render(); }
}

function draw() {
  const { width, height } = chart.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  chart.width = Math.round(width * scale);
  chart.height = Math.round(height * scale);
  const ctx = chart.getContext("2d");
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#403348";
  for (const x of [.2, .5, .8]) {
    ctx.beginPath(); ctx.moveTo(0, height * x); ctx.lineTo(width, height * x); ctx.stroke();
  }
  const replay = duel?.phase === PHASE.SETTLED;
  const sample = replay ? duel.prices : history;
  if (replay) {
    $("price").textContent = money.format(sample[2]);
    $("feed").textContent = "Recorded checkpoints";
    $("feed").classList.remove("live");
  }
  if (sample.length < 2) return;
  const min = Math.min(...sample) - .015, max = Math.max(...sample) + .015;
  ctx.beginPath();
  sample.forEach((price, index) => {
    const x = 3 + index / (sample.length - 1) * (width - 6);
    const y = 10 + (max - price) / (max - min) * (height - 20);
    if (!index) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#ffd164";
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

async function tickPrice() {
  if (duel?.phase === PHASE.SETTLED) return;
  try {
    const quote = await getPrice();
    if (quote.time !== latestQuote?.time) {
      history.push(quote.price);
      if (history.length > 45) history.shift();
      latestQuote = quote;
      $("price").textContent = money.format(quote.price);
      draw();
    }
    $("feed").textContent = "Pyth live";
    $("feed").classList.add("live");
  } catch {
    $("feed").textContent = "Waiting for Pyth";
    $("feed").classList.remove("live");
  }
}

async function syncClock() {
  try {
    const time = await connection.getBlockTime(await connection.getSlot("confirmed"));
    if (time) chainOffset = time - Math.floor(Date.now() / 1000);
  } catch { /* Keep the last known chain offset. */ }
}

if (web3) {
  connection = new web3.Connection(DEVNET_RPC, "confirmed");
  client = createDuelClient(web3, connection);
  $("wallet").onclick = () => withAction(connect, "Wallet connected. All transactions use Solana devnet.");
  const invite = new URLSearchParams(location.search).get("room");
  if (invite) {
    try { setRoom(new web3.PublicKey(invite)); }
    catch { say("This invite address is invalid."); }
  }
  render();
  void Promise.all([syncClock(), refresh(), tickPrice()]);
  setInterval(refresh, 3000);
  setInterval(refreshProofs, 10_000);
  setInterval(tickPrice, 3000);
  setInterval(syncClock, 15_000);
  setInterval(render, 1000);
  window.addEventListener("resize", draw);
} else {
  say("The Solana client could not load. Refresh to try again.");
}
