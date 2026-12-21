(() => {
  const PROGRAM_ID_STR = "3waakheRRC9pm7JNugisAsKQEVWSgGXEMGEXd4z2xpo8";
  const DEVNET_RPC = "https://api.devnet.solana.com";
  const priceFeed = import("./duel-client.mjs");
  const SYSTEM_PROGRAM_STR = "11111111111111111111111111111111";

  const state = (window.__dprState = {
    wallet: null,
    provider: null,
    connection: null,
    roomId: null,
    roomPda: null,
    vaultPda: null,
    playerStatePda: null,
    sessionKeypair: null,
    pythPrice: null,
    pythLive: false,
    lastSig: null,
  });

  const $ = (id) => document.getElementById(id);

  function setStatus(html) {
    const node = $("chainStatus");
    if (node) node.innerHTML = html;
  }

  function txLink(sig) {
    const short = sig.slice(0, 6) + "..." + sig.slice(-4);
    return `<a href="https://explorer.solana.com/tx/${sig}?cluster=devnet" target="_blank" rel="noopener">${short}</a>`;
  }

  function addrLink(addr) {
    const short = addr.slice(0, 5) + "..." + addr.slice(-4);
    return `<a href="https://explorer.solana.com/address/${addr}?cluster=devnet" target="_blank" rel="noopener">${short}</a>`;
  }

  function updateButtons() {
    const connected = !!state.wallet;
    if ($("btnCreateRoom")) $("btnCreateRoom").disabled = !connected;
    if ($("btnJoinRoom")) $("btnJoinRoom").disabled = !connected || !state.roomPda;
    if ($("btnStartChain")) $("btnStartChain").disabled = !connected || !state.roomPda;
    if ($("btnSyncPrice")) $("btnSyncPrice").disabled = !connected || !state.roomPda || !state.pythPrice;
  }

  async function ixDiscriminator(name) {
    const data = new TextEncoder().encode("global:" + name);
    const hash = await crypto.subtle.digest("SHA-256", data);
    return new Uint8Array(hash).slice(0, 8);
  }

  function encodeU64LE(n) {
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setBigUint64(0, BigInt(n), true);
    return new Uint8Array(buf);
  }

  function concatBytes(...arrays) {
    const total = arrays.reduce((sum, a) => sum + a.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  function getWalletProvider() {
    if (window.phantom?.solana?.isPhantom) return window.phantom.solana;
    if (window.solflare?.isSolflare) return window.solflare;
    if (window.backpack?.solana) return window.backpack.solana;
    if (window.solana) return window.solana;
    return null;
  }

  async function connectWallet() {
    const btn = $("walletBtn");
    const provider = getWalletProvider();
    if (!provider) {
      setStatus(`<span>No Solana wallet found · install <a href="https://phantom.app/" target="_blank" rel="noopener">Phantom</a></span>`);
      return;
    }
    try {
      const resp = await provider.connect();
      const pubkey = resp?.publicKey || provider.publicKey;
      state.provider = provider;
      state.wallet = pubkey;
      state.connection = new window.solanaWeb3.Connection(DEVNET_RPC, "confirmed");
      const bal = await state.connection.getBalance(pubkey);
      const sol = (bal / 1e9).toFixed(2);
      const short = pubkey.toBase58().slice(0, 4) + "..." + pubkey.toBase58().slice(-4);
      btn.textContent = `${short} · ${sol} SOL`;
      btn.classList.add("connected");
      setStatus(`<span>Connected · Program: ${addrLink(PROGRAM_ID_STR)}</span>`);
      updateButtons();
    } catch (e) {
      setStatus(`<span style="color:#dc2626;">Wallet connect cancelled</span>`);
    }
  }

  async function sendIx(ix, extraSigners = []) {
    const { Transaction } = window.solanaWeb3;
    const tx = new Transaction().add(...[].concat(ix));
    tx.feePayer = state.wallet;
    const { blockhash, lastValidBlockHeight } = await state.connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    if (extraSigners.length) tx.partialSign(...extraSigners);
    const signed = await state.provider.signTransaction(tx);
    const sig = await state.connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
    const result = await state.connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    if (result.value.err) throw new Error(`Devnet transaction failed: ${sig}`);
    state.lastSig = sig;
    return sig;
  }

  const vrfStatus = $("vrfStatus");
  const liveVrfButton = $("liveVrfBtn");
  const requestButton = $("requestLiveVrfBtn");

  function showVrfStatus(message, proof) {
    $("vrfPanel").hidden = false;
    vrfStatus.hidden = false;
    vrfStatus.textContent = message;
    if (proof) vrfStatus.insertAdjacentHTML("beforeend", ` ${txLink(proof)}`);
  }

  function waitForRequest() {
    showVrfStatus("Round paused at midpoint. Request the twist and approve the devnet transaction.");
    requestButton.hidden = false;
    return new Promise((resolve, reject) => {
      function cleanup() {
        requestButton.hidden = true;
        requestButton.removeEventListener("click", approve);
      }
      function approve() {
        clearTimeout(timer);
        cleanup();
        resolve();
      }
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("VRF request timed out. The practice round will finish without a twist."));
      }, 60_000);
      requestButton.addEventListener("click", approve);
    });
  }

  async function startVrfPractice() {
    const launchButtons = [liveVrfButton, $("startBtn"), $("fastDemoBtn")];
    launchButtons.forEach((button) => { button.disabled = true; });
    try {
      if (!getWalletProvider()) throw new Error("Connect a Solana wallet to request a live twist during practice.");
      if (!state.wallet) await connectWallet();
      if (!state.wallet) throw new Error("Connect a wallet funded with devnet SOL for account rent and transaction fees.");
      const { createVrfClient } = await import("./devnet-vrf.mjs");
      const client = createVrfClient(window.solanaWeb3, state.connection);
      const payer = state.wallet;
      const guest = window.solanaWeb3.Keypair.generate();
      const { room, instructions } = await client.setup(payer, guest.publicKey, state.pythPrice || 145.2);
      showVrfStatus("Approve the zero-buy-in devnet room setup. Account rent and transaction fees apply.");
      const setup = await sendIx(instructions, [guest]);
      showVrfStatus("Devnet room started. The arena uses practice trades and a live MagicBlock twist.", setup);
      window.startLiveVrfRound({
        showStatus: showVrfStatus,
        async requestTwist() {
          showVrfStatus("Waiting for the devnet round to reach its midpoint.");
          await client.waitForMidpoint(room);
          await waitForRequest();
          if (!payer.equals(state.wallet)) throw new Error("The connected wallet changed during this round.");
          showVrfStatus("Approve the MagicBlock VRF request in your wallet.");
          const request = await sendIx(await client.request(payer, room));
          showVrfStatus("Request confirmed. Waiting for MagicBlock to verify and apply the twist.", request);
          const result = await client.waitForCallback(room, () => {
            showVrfStatus("MagicBlock applied the twist. Finding the verified callback transaction…");
          });
          showVrfStatus(`MagicBlock callback verified · ${result.twist} · Explorer proof`, result.signature);
          return result.twist;
        },
      });
      $("startBtn").disabled = false;
      $("fastDemoBtn").disabled = false;
    } catch (error) {
      showVrfStatus(error.message || "Could not start practice with a live twist.");
      launchButtons.forEach((button) => { button.disabled = false; });
    }
  }

  async function createRoom() {
    if (!state.wallet || !window.solanaWeb3) return;
    const { PublicKey, TransactionInstruction } = window.solanaWeb3;
    try {
      setStatus(`<span>Sending create_room on devnet...</span>`);
      const programId = new PublicKey(PROGRAM_ID_STR);
      const systemProgram = new PublicKey(SYSTEM_PROGRAM_STR);
      const roomId = BigInt(Math.floor(Date.now() / 1000));
      const buyIn = 50_000_000n; // 0.05 SOL
      const durationSecs = 60n;
      const priceScaled = BigInt(Math.round((state.pythPrice || 145.2) * 1e6));

      const roomIdBytes = encodeU64LE(roomId);
      const [roomPda] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode("room"), state.wallet.toBytes(), roomIdBytes],
        programId
      );
      const [vaultPda] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode("vault"), roomPda.toBytes()],
        programId
      );

      const disc = await ixDiscriminator("create_room");
      const data = concatBytes(disc, roomIdBytes, encodeU64LE(buyIn), encodeU64LE(durationSecs), encodeU64LE(priceScaled));

      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: state.wallet, isSigner: true, isWritable: true },
          { pubkey: roomPda, isSigner: false, isWritable: true },
          { pubkey: vaultPda, isSigner: false, isWritable: true },
          { pubkey: systemProgram, isSigner: false, isWritable: false },
        ],
        data,
      });

      const sig = await sendIx(ix);
      state.roomId = roomId;
      state.roomPda = roomPda.toBase58();
      state.vaultPda = vaultPda.toBase58();
      setStatus(`<span>Room live ${addrLink(state.roomPda)} · tx ${txLink(sig)}</span>`);
      updateButtons();
    } catch (e) {
      setStatus(`<span style="color:#dc2626;">create_room failed: ${e.message?.slice(0, 56) || e}</span>`);
    }
  }

  async function joinRoom() {
    if (!state.wallet || !state.roomPda || !window.solanaWeb3) return;
    const { PublicKey, Keypair, TransactionInstruction } = window.solanaWeb3;
    try {
      setStatus(`<span>Sending join_room + session key...</span>`);
      const programId = new PublicKey(PROGRAM_ID_STR);
      const systemProgram = new PublicKey(SYSTEM_PROGRAM_STR);
      const roomPda = new PublicKey(state.roomPda);
      const vaultPda = new PublicKey(state.vaultPda);
      const [playerStatePda] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode("player"), roomPda.toBytes(), state.wallet.toBytes()],
        programId
      );
      const sessionKp = Keypair.generate();
      const disc = await ixDiscriminator("join_room");
      const data = concatBytes(disc, sessionKp.publicKey.toBytes());

      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: state.wallet, isSigner: true, isWritable: true },
          { pubkey: roomPda, isSigner: false, isWritable: true },
          { pubkey: vaultPda, isSigner: false, isWritable: true },
          { pubkey: playerStatePda, isSigner: false, isWritable: true },
          { pubkey: systemProgram, isSigner: false, isWritable: false },
        ],
        data,
      });

      const sig = await sendIx(ix);
      state.playerStatePda = playerStatePda.toBase58();
      state.sessionKeypair = sessionKp;
      setStatus(`<span>Joined! PDA ${addrLink(state.playerStatePda)} · tx ${txLink(sig)}</span>`);
      updateButtons();
    } catch (e) {
      setStatus(`<span style="color:#dc2626;">join_room failed: ${e.message?.slice(0, 56) || e}</span>`);
    }
  }

  async function startOnChain() {
    if (!state.wallet || !state.roomPda || !window.solanaWeb3) return;
    const { PublicKey, TransactionInstruction } = window.solanaWeb3;
    try {
      setStatus(`<span>Sending start_round...</span>`);
      const programId = new PublicKey(PROGRAM_ID_STR);
      const disc = await ixDiscriminator("start_round");
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: state.wallet, isSigner: true, isWritable: false },
          { pubkey: new PublicKey(state.roomPda), isSigner: false, isWritable: true },
        ],
        data: disc,
      });
      const sig = await sendIx(ix);
      setStatus(`<span>Round started · tx ${txLink(sig)}</span>`);
    } catch (e) {
      setStatus(`<span style="color:#dc2626;">start_round failed (need 2+ players): ${e.message?.slice(0, 42) || e}</span>`);
    }
  }

  async function pushPythPrice() {
    if (!state.wallet || !state.roomPda || !state.pythPrice || !window.solanaWeb3) return;
    const { PublicKey, TransactionInstruction } = window.solanaWeb3;
    try {
      const scaled = BigInt(Math.round(state.pythPrice * 1e6));
      setStatus(`<span>Pushing $${state.pythPrice.toFixed(2)} to devnet...</span>`);
      const programId = new PublicKey(PROGRAM_ID_STR);
      const disc = await ixDiscriminator("update_price");
      const data = concatBytes(disc, encodeU64LE(scaled));
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: state.wallet, isSigner: true, isWritable: false },
          { pubkey: new PublicKey(state.roomPda), isSigner: false, isWritable: true },
        ],
        data,
      });
      const sig = await sendIx(ix);
      setStatus(`<span>Price updated ($${state.pythPrice.toFixed(2)}) · tx ${txLink(sig)}</span>`);
    } catch (e) {
      setStatus(`<span style="color:#dc2626;">update_price failed: ${e.message?.slice(0, 48) || e}</span>`);
    }
  }

  async function pollPyth() {
    try {
      const { getPrice } = await priceFeed;
      const { price } = await getPrice();
      state.pythPrice = price;
      state.pythLive = true;
      $("priceFeedPill").textContent = `Pyth SOL/USD · $${price.toFixed(2)}`;
      updateButtons();
    } catch {
      state.pythLive = false;
      $("priceFeedPill").textContent = "Waiting for Pyth";
    }
  }

  $("walletBtn")?.addEventListener("click", connectWallet);
  liveVrfButton.addEventListener("click", startVrfPractice);
  $("btnCreateRoom")?.addEventListener("click", createRoom);
  $("btnJoinRoom")?.addEventListener("click", joinRoom);
  $("btnStartChain")?.addEventListener("click", startOnChain);
  $("btnSyncPrice")?.addEventListener("click", pushPythPrice);

  pollPyth();
  setInterval(pollPyth, 3000);
})();
