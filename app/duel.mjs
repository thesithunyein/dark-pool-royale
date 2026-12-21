import { DEVNET_RPC } from "./devnet-vrf.mjs";
import { CHECKPOINT_MAX_AGE, createDuelClient, getPrice, MOVES, PHASE, sameBytes, sealedMove, STAKE_SOL, TWISTS, TWIST_RULES } from "./duel-client.mjs";

if (!window.solanaWeb3 && document.readyState !== "complete") {
  await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
}

const $ = (id) => document.getElementById(id);
const web3 = window.solanaWeb3;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const chart = $("chart");
const history = [];
const proofs = {};
const featuredMatch = {
  room: "F43W4TcbF1MRP3zBTaRi9BN1X2R1uUnqdhaxE8W1giws",
  proofs: {
    open: "2A3UMyxtPhaf138EtxZczUJ1hMfoXdZCstTVEasrvN7JiyZLfMKuwsagZDVdJ86iyH11xBvVKQmZkk6vnq9L5qXg",
    mid: "4cpGtdpB3qwQHaiWRkzQNmirRzxMDK6LN6qGEqMj5EnbJgJn4jKeFauGWBsnz5wM8mzAFHaW9g4Gfv5Ctf7dDWvD",
    close: "2AAJGBa6tcWEc9Tdy4SMHYh7w5Sx6k4uyHoKsfqV6BugSyfMDZr6nawUqqwrDj8CnuqE1zrZtzapDcRukWW5J6W2",
    vrf: "4SX5r3sZztgXJ5xUYdge45BtBBqEVV5r248iagiHg3zYVtHuTnxKkXeeWSxPzZotV5bnhSSohH8JfuEGfYXsZ5J1",
    settle: "3fDMqg6Ww5ee2f93uvzwxbKUnZuPWW4MSdWhf1URbjiccNPbN3R7SvZH3f5LhTsANhWsUm8Wws5ai1xhc5WYfpX",
    claim: "3e7Mkkd5o1iqAq7MJvkBrLwBTEg7kM7C7Hmc3NTmAC5wR33W4dfZX9CurHKYqJXZ9VUwTz9ZKi93CNXsK1utMfuL"
  }
};
const names = ["Host", "Rival"];
const moveKeys = ["F", "L", "S"];
const emptySalt = Array(32).fill(0);
const phaseSeconds = [300, 30, 120, 30, 120];
let room, duel, wallet, provider, connection, client;
let busy = false, refreshing = false, readingProofs = false, chainOffset = 0, renderedActions = "";
let latestQuote = null;
let checkpointQuote = null;
let roomError = false;

function say(text, tone = "") {
  const status = $("status");
  status.textContent = text;
  status.dataset.tone = tone;
  status.hidden = !text;
}
function short(address) { const text = address.toBase58(); return `${text.slice(0, 4)}…${text.slice(-4)}`; }
function sol(lamports) { return `${(lamports / 1e9).toFixed(3)} devnet SOL`; }
function addressLink(address) { return `https://explorer.solana.com/address/${address}?cluster=devnet`; }
function txLink(signature) { return `https://explorer.solana.com/tx/${signature}?cluster=devnet`; }
function seat() { return wallet && duel ? duel.players.findIndex((player) => player.equals(wallet)) : -1; }
function storageKey(leg) { return `dpr:${room.toBase58()}:${wallet.toBase58()}:${leg}`; }
function localMoves(leg) { return JSON.parse(localStorage.getItem(storageKey(leg)) || "[]"); }

function myMove(leg, player) {
  try { return localMoves(leg).find((entry) => sameBytes(entry.commitment, duel.commitments[player][leg])); }
  catch { return null; }
}

function setRoom(next) {
  room = next;
  const url = new URL(location.href);
  url.searchParams.set("room", next.toBase58());
  window.history.replaceState(null, "", url);
  $("inviteLink").value = url.href;
  $("joinForm").hidden = true;
  $("newDuel").hidden = false;
  if (next.toBase58() === featuredMatch.room) {
    $("replayNav").setAttribute("aria-current", "page");
    document.querySelector(".nav-current").removeAttribute("aria-current");
  }
}

function walletProvider() {
  return window.phantom?.solana || window.solflare || window.backpack?.solana || window.solana;
}

async function connect() {
  provider = walletProvider();
  if (!provider) throw new Error("Open this page in a browser with a Solana wallet funded on devnet.");
  const result = await provider.connect();
  showWallet(result?.publicKey || provider.publicKey);
  provider.off?.("accountChanged", showWallet);
  provider.on?.("accountChanged", showWallet);
}

function showWallet(key) {
  wallet = key ? new web3.PublicKey(key) : null;
  $("wallet").textContent = wallet ? short(wallet) : "Connect wallet";
  render();
}

async function submit(instruction) {
  const block = await connection.getLatestBlockhash("confirmed");
  const tx = new web3.Transaction({ feePayer: wallet, recentBlockhash: block.blockhash }).add(instruction);
  say("Approve this devnet transaction in your wallet.");
  const signed = await provider.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());
  say("Transaction sent. Waiting for Solana confirmation…");
  const confirmation = await connection.confirmTransaction({ ...block, signature }, "confirmed");
  if (confirmation.value.err) throw new Error(`The devnet transaction failed (${signature.slice(0, 8)}…).`);
  return signature;
}

async function withAction(action, success) {
  if (busy) return;
  busy = true;
  say("Working…");
  render();
  try {
    await action();
    say(success, "success");
    await refresh();
  } catch (error) {
    const message = error?.message || "The action did not complete. Try again.";
    const hint = /reject|cancel|declin/i.test(message) ? "Wallet request canceled. Try again when you’re ready." :
      /insufficient|debit an account/i.test(message) ? "This wallet needs devnet SOL for the buy-in and fees." : message;
    say(hint, "error");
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
  if (room && roomError) return [action("retry", "Retry room", refresh, "Checking the room again.")];
  if (room && duel?.phase === PHASE.LOBBY) list.push(action("copy", "Copy invite", async () => {
    try { await navigator.clipboard.writeText($("inviteLink").value); }
    catch { $("inviteLink").focus(); $("inviteLink").select(); throw new Error("Invite selected. Copy it with your browser’s copy command."); }
  }, "Invite copied. Share it with a second player."));
  if (!wallet) {
    if (!room || (duel?.phase === PHASE.LOBBY && duel.players[1].equals(web3.PublicKey.default))) {
      list.unshift(action("connect", room ? "Connect to join" : "Connect to play", connect, "Wallet connected."));
    }
    return list;
  }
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

  if (phase === PHASE.LOBBY && now < deadline) {
    if (player < 0 && !rivalReady) send("join", `Join · ${STAKE_SOL} SOL`, () => client.join(actor, address), "Joined. The host can now start.");
    if (player === 0 && rivalReady && checkpointReady(now)) send("start", "Start duel", () => client.start(actor, address), "First leg started. Seal your position.");
    if (player === 0 && !rivalReady) send("cancel", "Cancel empty room", () => client.resolve(actor, address), "Room canceled. Claim your refund below.");
  }
  if (phase === PHASE.FIRST || phase === PHASE.SECOND) {
    const leg = phase === PHASE.FIRST ? 0 : 1;
    if (player >= 0 && now < deadline) {
      for (const index of [1, 0, 2]) {
        list.push({ ...action(`leg-${leg}-${index}`, MOVES[index], () => lockMove(leg, index), `${MOVES[index]} sealed on devnet.`), move: index, selected: myMove(leg, player)?.move === index });
      }
    }
    if (player === 0 && now >= deadline && now < deadline + 120 && checkpointReady(now, deadline)) {
      if (leg === 0) send("vrf", "Request MagicBlock twist", () => client.request(actor, address), "Checkpoint verified. Waiting for the MagicBlock callback.");
      else send("finish", "Verify closing price", () => client.finish(actor, address), "Closing price verified. Both wallets can now reveal.");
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

function checkpointReady(now, earliest = -Infinity) {
  return checkpointQuote && checkpointQuote.time >= earliest && checkpointQuote.time >= now - CHECKPOINT_MAX_AGE && checkpointQuote.time <= now + 5;
}

function phaseText(now) {
  if (roomError) return ["Room unavailable", "Check the invite or start a new duel from the arena."];
  if (!duel) return [room ? "Loading duel" : "Open a duel", room ? "Fetching the room from Solana devnet…" : wallet ? "Create a room and share your invite with a friend." : "Connect a devnet wallet to create a room."];
  const { phase, deadline, players, revealed } = duel;
  switch (phase) {
    case PHASE.LOBBY: return now >= deadline ? ["Lobby expired", "Open refunds to claim back any locked stake."] : ["Waiting room", players[1].equals(web3.PublicKey.default) ? "Share the invite to fill the rival seat." : checkpointReady(now) ? "Both stakes are locked. The host can start." : "Waiting for a fresh opening price from Pyth."];
    case PHASE.FIRST: return now < deadline ? ["First leg", "Lock in UP, WAIT, or DOWN before time runs out."] : ["Midpoint", checkpointReady(now, deadline) ? "The host can verify the midpoint price and draw the twist." : "Waiting for Pyth’s next verified checkpoint."];
    case PHASE.VRF: return ["Drawing the twist", "The second leg starts when MagicBlock confirms the rule."];
    case PHASE.SECOND: return now < deadline ? ["Second leg", "Read the new rule and lock in your next move."] : ["Market closed", checkpointReady(now, deadline) ? "The host can verify the close to open reveals." : "Waiting for Pyth’s next verified checkpoint."];
    case PHASE.REVEAL: return ["Reveal", revealed.every(Boolean) ? "Both picks are public. Finalize the result to open claims." : "Reveal from the browser you used to seal your picks."];
    case PHASE.SETTLED: return ["Duel settled", "The final scores and payouts are recorded on Solana."];
    default: return ["Duel refunded", "The match expired. Joined wallets can claim back their stakes."];
  }
}

function render() {
  if (!web3) return;
  const now = Math.floor(Date.now() / 1000) + chainOffset;
  const player = seat();
  const [phase, description] = phaseText(now);
  document.body.toggleAttribute("data-open-lobby", !room && !wallet);
  $("phase").textContent = phase;
  $("phaseDetail").textContent = description;
  const remaining = duel && duel.phase < PHASE.SETTLED ? Math.max(0, duel.deadline - now) : null;
  $("clock").hidden = remaining === null;
  $("clock").toggleAttribute("data-urgent", remaining !== null && remaining <= 8);
  $("clockLabel").textContent = ["Lobby", "First leg", "VRF timeout", "Second leg", "Reveal"][duel?.phase] || "Time left";
  $("timer").textContent = remaining === null ? "—" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const progress = $("clockProgress");
  progress.max = phaseSeconds[duel?.phase] ?? 30;
  progress.value = remaining ?? 0;
  $("wallet").disabled = busy;

  const stage = Math.min(duel?.phase ?? 0, 5);
  $("arena").toggleAttribute("data-complete", duel?.phase === PHASE.SETTLED);
  [...$("steps").children].forEach((item, index) => {
    item.toggleAttribute("data-done", index < stage);
    if (index === stage) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  const winner = duel?.payouts.findIndex((amount) => amount > STAKE_SOL * 1e9) ?? -1;
  ["host", "rival"].forEach((side, index) => {
    const card = $(index ? "fighterRival" : "fighterHost");
    const owner = duel?.players[index];
    const present = owner && !owner.equals(web3.PublicKey.default);
    const revealed = duel?.revealed[index];
    const leg = duel?.phase >= PHASE.SECOND ? 1 : 0;
    $(`${side}Owner`).textContent = present ? `${short(owner)}${index === player ? " · YOU" : ""}` : "Open seat";
    let detail = revealed ? [...duel.moves[index]].map((move) => MOVES[move]).join(" → ") :
      duel?.hasMove[index][leg] ? "Move sealed" : present ? "Ready" : "Waiting for player";
    if (duel && index === player && !duel.revealed[index]) {
      const mine = myMove(leg, player);
      if (mine) detail = `${MOVES[mine.move]} sealed`;
    }
    $(`${side}Move`).textContent = detail;
    const score = $(`${side}Score`);
    score.hidden = !revealed;
    if (revealed) score.textContent = `${duel.scores[index] > 0 ? "+" : ""}${duel.scores[index]} bps`;
    card.toggleAttribute("data-winner", winner === index);
    card.toggleAttribute("data-sealed", !revealed && !!duel?.hasMove[index][leg]);
  });

  $("twist").hidden = !duel?.twist;
  if (duel?.twist) {
    $("twistName").textContent = TWISTS[duel.twist];
    $("twistRule").textContent = TWIST_RULES[duel.twist];
  }
  $("twistProof").hidden = !proofs.vrf;
  if (proofs.vrf) $("twistProof").href = txLink(proofs.vrf);
  $("invite").hidden = duel?.phase !== PHASE.LOBBY;
  ["openPrice", "midPrice", "endPrice"].forEach((id, index) => {
    $(id).textContent = duel?.prices[index] ? money.format(duel.prices[index]) : "—";
  });

  const actions = actionList(now, player);
  const actionKey = actions.map(({ id, selected }) => `${id}:${!!selected}`).join(":") + `:${busy}:${wallet || ""}`;
  if (renderedActions !== actionKey) {
    renderedActions = actionKey;
    $("actions").replaceChildren(...actions.map(({ id, label, run, done, move, selected }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (move !== undefined) {
        button.className = "move-button";
        button.dataset.move = move;
        button.setAttribute("aria-pressed", String(selected));
        button.setAttribute("aria-keyshortcuts", moveKeys[move]);
        const hotkey = document.createElement("kbd");
        hotkey.textContent = moveKeys[move];
        hotkey.setAttribute("aria-hidden", "true");
        button.append(hotkey);
      }
      button.disabled = busy;
      if (["copy", "cancel", "refund"].includes(id)) button.className = "secondary";
      button.onclick = () => withAction(run, done);
      return button;
    }));
  }

  $("results").hidden = !room || !duel || duel.phase < PHASE.SETTLED;
  if (!room || !duel) return;
  $("summary").textContent = duel?.phase === PHASE.SETTLED ? winner >= 0 ? `${names[winner]} wins ${sol(duel.payouts[winner])}${duel.claimed[winner] ? " · Payment claimed" : ""}.` : "Split result · Both wallets can claim their stakes." :
    duel?.phase === PHASE.REFUNDED ? "Refunds opened on devnet." : "The callback and settlement links appear as the duel progresses.";
  const links = [["Duel account", addressLink(room)]];
  if (proofs.open) links.push(["Pyth opening price", txLink(proofs.open)]);
  if (proofs.mid) links.push(["Pyth midpoint price", txLink(proofs.mid)]);
  if (proofs.close) links.push(["Pyth closing price", txLink(proofs.close)]);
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
    const prevPhase = duel?.phase;
    duel = await client.read(room);
    roomError = false;
    // The featured match has finalized proofs. Use live state before showing their saved links.
    if (room.toBase58() === featuredMatch.room && duel.phase === PHASE.SETTLED && duel.claimed.some(Boolean)) {
      Object.assign(proofs, featuredMatch.proofs);
    }
    if (duel.phase !== prevPhase || (duel.claimed.some(Boolean) && !proofs.claim)) void refreshProofs();
  }
  catch (error) {
    if (!duel) {
      roomError = true;
      say(error.message, "error");
    }
  }
  finally {
    refreshing = false;
    render();
    if (duel?.phase === PHASE.SETTLED) draw();
  }
}

async function refreshProofs() {
  if (!duel || readingProofs) return;
  readingProofs = true;
  try {
    // Publish proof links as they arrive so a slow RPC response cannot hide the links already verified.
    const publishProof = async (kind, available) => {
      if (!available || proofs[kind]) return;
      proofs[kind] = await client.findProof(room, kind);
      render();
    };
    await publishProof("claim", duel.claimed.some(Boolean));
    await publishProof("settle", duel.phase >= PHASE.SETTLED);
    await publishProof("vrf", !!duel.twist);
  } catch { /* A later poll can recover from an RPC timeout. */ }
  finally { readingProofs = false; render(); }
}

function draw() {
  const { width, height } = chart.getBoundingClientRect();
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  chart.width = Math.round(width * scale);
  chart.height = Math.round(height * scale);
  const ctx = chart.getContext("2d");
  ctx.scale(scale, scale);
  const replay = duel?.phase === PHASE.SETTLED;
  const sample = replay ? duel.prices : history;
  if (replay) {
    $("price").textContent = money.format(sample[2]);
    $("feed").textContent = "Recorded checkpoints";
    $("feed").classList.remove("live");
  }
  const mark = replay ? sample[2] : sample.at(-1);
  const opening = duel?.prices[0];
  const delta = $("priceDelta");
  delta.hidden = !mark || !opening;
  if (!delta.hidden) {
    const change = (mark / opening - 1) * 100;
    delta.dataset.direction = change >= 0 ? "up" : "down";
    delta.textContent = `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}% since open`;
  }
  const left = 14, right = width - 61, top = 14, bottom = height - 12;
  const min = sample.length ? Math.min(...sample) - .012 : 0;
  const max = sample.length ? Math.max(...sample) + .012 : 1;
  ctx.strokeStyle = "#303751";
  ctx.fillStyle = "#bebcd2";
  ctx.font = '10px "IBM Plex Mono", monospace';
  for (const position of [0, .33, .66, 1]) {
    const y = top + position * (bottom - top);
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    if (sample.length) ctx.fillText(money.format(max - position * (max - min)), right + 6, y + 3);
  }
  if (!sample.length) return;
  const points = sample.map((price, index) => [
    left + index / Math.max(1, sample.length - 1) * (right - left),
    top + (max - price) / (max - min) * (bottom - top),
  ]);
  const [lastX, lastY] = points.at(-1);
  if (points.length > 1) {
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, "#61e8f047");
    fill.addColorStop(1, "#61e8f005");
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.lineTo(lastX, bottom); ctx.lineTo(left, bottom); ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = "#78eced";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.stroke();
  for (const [x, y] of replay ? points : [[lastX, lastY]]) {
    ctx.beginPath(); ctx.arc(x, y, 4, 0, 2 * Math.PI);
    ctx.fillStyle = "#78eced";
    ctx.fill();
  }
}

async function tickPrice() {
  if (duel?.phase === PHASE.SETTLED) return;
  try {
    const quote = await getPrice();
    if (duel?.phase === PHASE.SETTLED) return;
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

async function syncCheckpoint() {
  if (!room || !duel || duel.phase > PHASE.SECOND) return;
  try { checkpointQuote = await client.checkpointQuote(); }
  catch { checkpointQuote = null; }
  render();
}

$("openRules").onclick = () => $("rulesDialog").showModal();
$("joinForm").onclick = () => $("inviteDialog").showModal();
$("roomEntry").oninput = () => {
  $("inviteError").hidden = true;
  $("roomEntry").removeAttribute("aria-invalid");
};

if (web3) {
  connection = new web3.Connection(DEVNET_RPC, "confirmed");
  client = createDuelClient(web3, connection);
  $("wallet").onclick = () => withAction(connect, "Wallet connected. All transactions use Solana devnet.");
  $("openInvite").onsubmit = (event) => {
    event.preventDefault();
    const entered = $("roomEntry").value.trim();
    let address = entered;
    try { address = new URL(entered).searchParams.get("room"); } catch { /* A bare address also works. */ }
    try {
      if (!address) throw new Error("Missing room address");
      const next = new web3.PublicKey(address);
      const url = new URL(location.href);
      url.searchParams.set("room", next.toBase58());
      $("enterRoom").disabled = true;
      location.assign(url);
    } catch {
      $("inviteError").hidden = false;
      $("inviteError").textContent = "Enter a valid invite link or Solana room address.";
      $("roomEntry").setAttribute("aria-invalid", "true");
      $("roomEntry").focus();
    }
  };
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
  setInterval(syncCheckpoint, 3000);
  setInterval(render, 1000);
  window.addEventListener("resize", draw);
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector("dialog[open]") || event.target.closest?.("input, textarea, [contenteditable]")) return;
    const move = moveKeys.indexOf(event.key.toUpperCase());
    if (move < 0) return;
    const button = $("actions").querySelector(`[data-move="${move}"]`);
    if (button && !button.disabled) {
      event.preventDefault();
      button.click();
    }
  });
  draw();
} else {
  $("actions").replaceChildren();
  $("wallet").disabled = true;
  $("joinForm").disabled = true;
  say("The Solana client could not load. Refresh to try again.", "error");
}
