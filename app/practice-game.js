(() => {
  const ROUND_SECS = 60;
  const POT_SOL = 0.20;
  const TWISTS = [
    { key: "DoublePnl", label: "2X SCORE", desc: "Score swings count double." },
    { key: "InvertScoring", label: "REVERSE", desc: "Lowest score now wins." },
    { key: "DoubleCut", label: "2 OUT", desc: "BOTTOM 2 OUT" }
  ];

  let roundNum = 1;
  let phase = "idle";
  let timeLeft = ROUND_SECS;
  let duration = ROUND_SECS;
  let tickTimer = null;
  let priceTimer = null;
  let soundOn = true;
  let audioCtx = null;

  let startPrice = 145.20;
  let currentPrice = 145.20;
  let prices = [];
  let activeTwist = null;
  let twistTriggered = false;
  let vrfRound = null;
  let players = [];

  const el = (id) => document.getElementById(id);
  const canvas = el("priceChart");
  const ctx = canvas.getContext("2d");

  function ensureAudio() {
    try {
      if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx && audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        audioCtx.resume().catch(() => {});
      }
    } catch (_) {
      audioCtx = null;
    }
  }
  function beep(freq, dur = 0.06, type = "sine", gainVal = 0.05) {
    if (!soundOn || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.value = gainVal;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      osc.stop(audioCtx.currentTime + dur + 0.01);
    } catch (_) {}
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  function fmtBps(v) {
    const n = Math.round(v);
    return `${n > 0 ? "+" : ""}${n}`;
  }
  function addFeed(tag, body, cls = "") {
    const box = el("feedBox");
    const item = document.createElement("div");
    item.className = "feed-item";
    const t = fmtTime(duration - timeLeft);
    item.innerHTML = `<div class="feed-head"><span class="feed-tag ${cls}">${tag}</span><span class="feed-t">${t}</span></div><div class="feed-body">${body}</div>`;
    box.appendChild(item);
    box.scrollTop = box.scrollHeight;
  }

  function initPlayers() {
    players = [
      { id: "you", name: "You", addr: "8xK9mN2pR4qT7vW3yZ", isYou: true, dir: "Flat", entry: currentPrice, realized: 0, trades: 0, isPrivate: true, eliminated: false, payout: 0 },
      { id: "r1", name: "0xKuro", addr: "4mV7cB1qL8xP2rT9aE", isYou: false, dir: "Flat", entry: currentPrice, realized: 0, trades: 0, isPrivate: true, eliminated: false, payout: 0, agg: 0.55 },
      { id: "r2", name: "Sable", addr: "9zQ2dH5wK3nM6yR1uF", isYou: false, dir: "Flat", entry: currentPrice, realized: 0, trades: 0, isPrivate: true, eliminated: false, payout: 0, agg: 0.35 },
      { id: "r3", name: "Delta9", addr: "2pL8xC4vN7bM1kJ6hD", isYou: false, dir: "Flat", entry: currentPrice, realized: 0, trades: 0, isPrivate: true, eliminated: false, payout: 0, agg: 0.72 }
    ];
  }

  function unrealizedBps(p) {
    if (p.dir === "Flat" || p.entry <= 0) return 0;
    const raw = ((currentPrice - p.entry) / p.entry) * 10000;
    let signed = p.dir === "Long" ? raw : -raw;
    if (activeTwist) {
      if (activeTwist.key === "DoublePnl") signed *= 2;
      if (activeTwist.key === "InvertScoring") signed = -signed;
    }
    return signed;
  }
  function totalBps(p) { return p.realized + unrealizedBps(p); }

  function setDir(p, dir, logIt = false) {
    if (p.dir === dir) return;
    if (p.dir !== "Flat") p.realized += unrealizedBps(p);
    p.dir = dir;
    p.entry = currentPrice;
    p.trades += 1;
    if (logIt) {
      const lbl = dir === "Long" ? "UP" : dir === "Short" ? "DOWN" : "WAIT";
      addFeed("MOVE", `${p.name} picked ${lbl} at $${currentPrice.toFixed(2)}`, "ok");
    }
  }

  function startRound(liveRound, seconds = ROUND_SECS) {
    ensureAudio();
    clearInterval(tickTimer);
    clearInterval(priceTimer);
    vrfRound = liveRound?.requestTwist ? liveRound : null;
    if (!vrfRound) el("vrfPanel").hidden = true;
    phase = "live";
    el("restartPractice").hidden = !!vrfRound;
    duration = seconds;
    timeLeft = duration;
    startPrice = 144 + Math.random() * 4;
    currentPrice = startPrice;
    prices = Array.from({ length: 28 }, (_, i) => startPrice + Math.sin(i * 0.45) * 0.16);
    activeTwist = null;
    twistTriggered = false;

    el("gameNum").textContent = `Round ${roundNum}`;
    roundNum += 1;

    initPlayers();
    setDir(players[1], Math.random() > 0.5 ? "Long" : "Short");
    setDir(players[2], Math.random() > 0.5 ? "Short" : "Long");
    setDir(players[3], Math.random() > 0.5 ? "Long" : "Short");

    el("feedBox").innerHTML = "";
    el("chartOverlay").hidden = true;
    el("twistPill").classList.remove("active");
    el("twistLabel").textContent = vrfRound ? "Live MagicBlock twist" : "Midpoint twist";
    el("twistDetail").textContent = `Draw at ${fmtTime(duration / 2)} remaining.`;
    el("practicePhase").textContent = "Pick a direction. Bot positions are sealed.";
    setControlsDisabled(false);

    addFeed("PRACTICE", vrfRound ? "Live MagicBlock twist. Arena, bots, and scoring are simulated. Zero buy-in." : "Simulated stakes and bots.", "warn");
    addFeed("HIDDEN", "Practice moves stay hidden until 0:00.", "ok");
    beep(520, 0.08, "triangle", 0.06);
    renderAll();

    priceTimer = setInterval(stepPrice, 350);
    tickTimer = setInterval(stepClock, 1000);
  }

  function stepPrice() {
    if (phase !== "live" || vrfRound?.waiting) return;
    const vol = activeTwist && activeTwist.key === "DoublePnl" ? 0.58 : 0.38;
    currentPrice = Math.max(80, currentPrice + (Math.random() - 0.5) * vol);
    prices.push(currentPrice);
    if (prices.length > 85) prices.shift();

    players.slice(1).forEach((b) => {
      if (Math.random() < 0.08 * b.agg) setDir(b, Math.random() > 0.5 ? "Long" : "Short");
    });
    renderAll();
  }

  async function stepClock() {
    if (phase !== "live" || vrfRound?.waiting) return;
    timeLeft -= 1;
    if (timeLeft === duration / 2 && !twistTriggered && vrfRound) {
      const round = vrfRound;
      round.waiting = true;
      el("practicePhase").textContent = "Round paused for the live twist.";
      setControlsDisabled(true);
      renderAll();
      try {
        const key = await round.requestTwist();
        if (vrfRound === round) triggerTwist(key);
      } catch (error) {
        if (vrfRound === round) {
          round.showStatus(error.message);
          addFeed("VRF", "Round continued without a twist.", "warn");
          el("twistLabel").textContent = "Twist unavailable";
          el("twistDetail").textContent = "Original scoring still applies.";
        }
      } finally {
        round.waiting = false;
        if (vrfRound === round) {
          el("practicePhase").textContent = "Pick a direction for the rest of the round.";
          setControlsDisabled(false);
        }
      }
    } else if (timeLeft === duration / 2 && !twistTriggered) {
      triggerTwist();
    }
    if (timeLeft <= 5 && timeLeft > 0) beep(640, 0.04, "sine", 0.04);
    if (timeLeft <= 0) {
      timeLeft = 0;
      settleRound();
      return;
    }
    renderAll();
  }

  window.startLiveVrfRound = startRound;
  function triggerTwist(key) {
    twistTriggered = true;
    activeTwist = key ? TWISTS.find((twist) => twist.key === key) : TWISTS[Math.floor(Math.random() * TWISTS.length)];
    el("twistPill").classList.add("active");
    el("twistLabel").textContent = `${activeTwist.label}`;
    el("twistDetail").textContent = activeTwist.desc;
    const card = el("arenaCard");
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
    addFeed("TWIST", `${activeTwist.label} — ${activeTwist.desc}`, "warn");
    beep(280, 0.14, "sawtooth", 0.05);
  }

  function settleRound() {
    clearInterval(tickTimer);
    clearInterval(priceTimer);
    phase = "settled";
    el("restartPractice").hidden = true;
    el("liveVrfBtn").disabled = false;
    setControlsDisabled(true);

    const ranked = players.map((p) => ({ p, score: totalBps(p) })).sort((a, b) => a.score - b.score);
    const cuts = activeTwist && activeTwist.key === "DoubleCut" ? 2 : 1;
    const survivors = players.length - cuts;
    const share = vrfRound ? 0 : POT_SOL / survivors;

    ranked.forEach((it, idx) => {
      it.p.isPrivate = false;
      it.p.finalScore = it.score;
      it.p.eliminated = idx < cuts;
      it.p.payout = it.p.eliminated ? 0 : share;
    });

    const you = players[0];
    el("practicePhase").textContent = "Round complete. All positions are revealed.";
    el("overlayTitle").textContent = you.eliminated ? "Eliminated" : "You survived";
    el("overlaySub").textContent = `Final score ${fmtBps(you.finalScore)} bps · ${survivors} of ${players.length} survived.`;
    el("chartOverlay").hidden = false;

    addFeed("DONE", vrfRound ? `${cuts} out · ${survivors} survived · Practice round complete.` : `${cuts} out · ${survivors} split the simulated pot.`, "ok");
    beep(you.eliminated ? 190 : 659, 0.2, "triangle", 0.06);
    renderAll();
  }

  function setControlsDisabled(dis) {
    ["btnLong", "btnFlat", "btnShort"].forEach((id) => { el(id).disabled = dis; });
  }

  function renderPlayers() {
    const ranked = [...players].sort((a, b) => totalBps(a) - totalBps(b));
    const cuts = activeTwist?.key === "DoubleCut" ? 2 : 1;
    for (const player of players) {
      const card = el("card-" + player.id);
      const reveal = player.isYou || phase === "settled";
      const score = phase === "settled" ? player.finalScore : totalBps(player);
      const choice = player.dir === "Long" ? "UP" : player.dir === "Short" ? "DOWN" : "WAIT";
      card.toggleAttribute("data-out", phase === "settled" && player.eliminated);
      card.toggleAttribute("data-sealed", !reveal && phase === "live");
      card.querySelector(".practice-move").textContent = reveal ? choice : phase === "live" ? "Sealed" : "Ready";
      card.querySelector(".practice-score").textContent = reveal ? fmtBps(score) + " bps" : "—";
    }
    const standing = el("standingBadge");
    standing.textContent = phase === "idle" ? "Ready" : phase === "settled" ? (players[0].eliminated ? "Eliminated" : "Survived") :
      (ranked.findIndex((player) => player.isYou) >= cuts ? "Safe" : "At risk");
  }

  function drawChart() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (!w || !h || prices.length < 2) return;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const you = players[0];
    const showEntry = phase === "live" && you && you.dir !== "Flat";
    const minP = Math.min(...prices, showEntry ? you.entry : Infinity) - 0.35;
    const maxP = Math.max(...prices, showEntry ? you.entry : -Infinity) + 0.35;
    const range = Math.max(0.5, maxP - minP);
    const left = 13, right = w - 60, top = 14, bottom = h - 13;

    ctx.strokeStyle = "#393e49";
    ctx.fillStyle = "#bfc4cc";
    ctx.lineWidth = 1;
    ctx.font = '10px "IBM Plex Mono", monospace';
    for (const position of [0, .33, .66, 1]) {
      const y = top + position * (bottom - top);
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillText(`$${(maxP - position * range).toFixed(2)}`, right + 6, y + 3);
    }

    const xOf = (i) => left + (i / (prices.length - 1)) * (right - left);
    const yOf = (p) => bottom - ((p - minP) / range) * (bottom - top);

    // Soft golden gradient fill underneath line
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(245, 179, 36, 0.24)");
    grad.addColorStop(1, "rgba(245, 179, 36, 0.0)");

    ctx.beginPath();
    prices.forEach((p, i) => {
      const x = xOf(i), y = yOf(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineTo(xOf(prices.length - 1), bottom);
    ctx.lineTo(left, bottom);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Golden price line
    ctx.strokeStyle = "#f5b324";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    prices.forEach((p, i) => {
      const x = xOf(i), y = yOf(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Entry line
    if (showEntry) {
      const ey = yOf(you.entry);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = you.dir === "Long" ? "rgba(74,222,128,0.65)" : "rgba(220,38,38,0.65)";
      ctx.beginPath(); ctx.moveTo(left, ey); ctx.lineTo(right, ey); ctx.stroke();
      ctx.restore();
    }

    // Glowing endpoint dot
    const lx = xOf(prices.length - 1);
    const ly = yOf(prices[prices.length - 1]);
    ctx.fillStyle = "rgba(245,179,36,0.28)";
    ctx.beginPath(); ctx.arc(lx, ly, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffcf5a";
    ctx.beginPath(); ctx.arc(lx, ly, 3.6, 0, Math.PI * 2); ctx.fill();
  }

  function renderAll() {
    const pct = ((currentPrice - startPrice) / startPrice) * 100;
    el("priceDisplay").textContent = `$${currentPrice.toFixed(2)}`;
    const dEl = el("priceDelta");
    dEl.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    dEl.dataset.direction = pct >= 0 ? "up" : "down";
    el("sbTimer").textContent = fmtTime(timeLeft);
    el("trainingProgress").max = duration;
    el("trainingProgress").value = timeLeft;
    el("trainingClock").toggleAttribute("data-urgent", phase === "live" && timeLeft <= 5);

    const you = players[0];
    if (you) {
      [["btnLong", "Long"], ["btnFlat", "Flat"], ["btnShort", "Short"]].forEach(([id, direction]) => {
        el(id).setAttribute("aria-pressed", String(phase === "live" && you.dir === direction));
      });
      const tot = totalBps(you);
      const tEl = el("mTotal");
      tEl.textContent = fmtBps(tot);
      tEl.className = `v ${tot > 0 ? "pos" : tot < 0 ? "neg" : ""}`;
      el("mTrades").textContent = String(you.trades);
    }
    renderPlayers();
    drawChart();
  }

  el("startBtn").addEventListener("click", () => startRound());
  el("fastDemoBtn").addEventListener("click", () => startRound(null, 20));
  el("restartPractice").addEventListener("click", () => startRound(null, duration));
  el("openPracticeRules").addEventListener("click", () => el("practiceRules").showModal());
  el("openChainModalBtn").addEventListener("click", () => el("chainModal").showModal());
  el("btnLong").addEventListener("click", () => { if (phase !== "live") return; ensureAudio(); setDir(players[0], "Long", true); beep(580, 0.05, "triangle", 0.05); renderAll(); });
  el("btnFlat").addEventListener("click", () => { if (phase !== "live") return; ensureAudio(); setDir(players[0], "Flat", true); beep(360, 0.05, "sine", 0.04); renderAll(); });
  el("btnShort").addEventListener("click", () => { if (phase !== "live") return; ensureAudio(); setDir(players[0], "Short", true); beep(440, 0.05, "triangle", 0.05); renderAll(); });

  el("soundToggle").addEventListener("click", () => {
    soundOn = !soundOn;
    el("soundToggle").setAttribute("aria-pressed", String(soundOn));
  });

  window.addEventListener("keydown", (e) => {
    if (phase !== "live" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    const k = e.key.toLowerCase();
    if (k === "l") el("btnLong").click();
    if (k === "f") el("btnFlat").click();
    if (k === "s") el("btnShort").click();
  });
  window.addEventListener("resize", drawChart);

  prices = Array.from({ length: 34 }, (_, i) => startPrice + Math.sin(i * 0.38) * 0.38 + (i * 0.012));
  currentPrice = prices[prices.length - 1];
  initPlayers();
  addFeed("READY", "Three practice opponents are queued.", "ok");
  renderAll();
})();
