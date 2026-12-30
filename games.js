import {
  CARROM_SCORING,
  COIN_SVG,
  FREE_FIRE_MODES,
  escapeHtml
} from "./constants.js";

let carromState = null;

export function renderGameScreen(route, state, handlers) {
  if (route === "/games/carrom") return renderCarromScreen(state, handlers);
  if (route === "/games/ludo") return renderLudoScreen();
  if (route === "/games/snakes") return renderSnakesScreen(state);
  if (route === "/games/freefire") return renderFreeFireScreen(state);
  return "";
}

function renderCarromScreen(state) {
  const s = state.carrom || { white: 0, black: 0, queen: 0, fouls: 0, score: 0, status: "Aim & tap STRIKE to test Carrom scoring." };
  return `
    <div class="section-head">
      <h2 class="section-title">CARROM ARENA</h2>
      <span class="pill">20 / 10 / 50 / -50</span>
    </div>
    <div class="card stack">
      <div class="row">
        <div>
          <div class="muted">LIVE BOARD SCORE</div>
          <div id="carrom-score" style="font-size:26px;font-weight:800;color:var(--gold-hi)">${s.score}</div>
        </div>
        <div style="text-align:right">
          <div class="muted">SCORING RULES</div>
          <div class="sec">White +${CARROM_SCORING.white} &bull; Black +${CARROM_SCORING.black}</div>
          <div class="sec">Queen +${CARROM_SCORING.queen} &bull; Foul ${CARROM_SCORING.foulPenalty}</div>
        </div>
      </div>
      <canvas id="carrom-canvas" class="carrom-canvas" width="360" height="360" aria-label="Interactive Carrom board"></canvas>
      <div class="field">
        <label for="carrom-striker-pos">Striker Position</label>
        <input id="carrom-striker-pos" type="range" min="18" max="82" value="${s.strikerPct ?? 50}" />
      </div>
      <div class="field">
        <label for="carrom-angle">Aim Angle</label>
        <input id="carrom-angle" type="range" min="-65" max="65" value="${s.angleDeg ?? 0}" />
      </div>
      <div class="grid-2">
        <button id="carrom-strike-btn" class="btn-gold" type="button">STRIKE</button>
        <button id="carrom-reset-btn" class="btn-outline" type="button">RESET BOARD</button>
      </div>
      <div class="actions-wrap">
        <span class="pill">W: ${s.white}</span>
        <span class="pill">B: ${s.black}</span>
        <span class="pill">Q: ${s.queen}</span>
        <span class="pill pill-danger">Fouls: ${s.fouls}</span>
      </div>
      <p id="carrom-status" class="muted" style="margin:0">${escapeHtml(s.status)}</p>
    </div>
  `;
}

export function mountCarromCanvas(state) {
  const canvas = document.getElementById("carrom-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  if (!carromState) {
    resetCarromState();
  }
  state.carrom = state.carrom || { white: 0, black: 0, queen: 0, fouls: 0, score: 0, strikerPct: 50, angleDeg: 0, status: "Aim & tap STRIKE." };

  const posInput = document.getElementById("carrom-striker-pos");
  const angleInput = document.getElementById("carrom-angle");
  const strikeBtn = document.getElementById("carrom-strike-btn");
  const resetBtn = document.getElementById("carrom-reset-btn");

  const syncUi = () => {
    const sc = document.getElementById("carrom-score");
    const st = document.getElementById("carrom-status");
    if (sc) sc.textContent = String(state.carrom.score);
    if (st) st.textContent = state.carrom.status;
    document.querySelectorAll(".actions-wrap .pill").forEach((el, i) => {
      if (i === 0) el.textContent = `W: ${state.carrom.white}`;
      if (i === 1) el.textContent = `B: ${state.carrom.black}`;
      if (i === 2) el.textContent = `Q: ${state.carrom.queen}`;
      if (i === 3) el.textContent = `Fouls: ${state.carrom.fouls}`;
    });
  };

  function draw() {
    const W = canvas.width;
    const pad = 22;
    ctx.clearRect(0, 0, W, W);

    // Outer walnut frame
    ctx.fillStyle = "#2b190d";
    ctx.fillRect(0, 0, W, W);
    // Playing surface
    ctx.fillStyle = "#d9c29c";
    ctx.fillRect(pad, pad, W - pad * 2, W - pad * 2);
    ctx.strokeStyle = "#5c3b1d";
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, W - pad * 2, W - pad * 2);

    // Center royal star ring
    ctx.strokeStyle = "#9e7b23";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#8a232e";
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, 14, 0, Math.PI * 2);
    ctx.fill();

    // Baseline
    ctx.strokeStyle = "#4d3319";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(64, W - 64);
    ctx.lineTo(W - 64, W - 64);
    ctx.stroke();

    // 4 Corner Pockets
    const pockets = [
      [pad + 12, pad + 12],
      [W - pad - 12, pad + 12],
      [pad + 12, W - pad - 12],
      [W - pad - 12, W - pad - 12]
    ];
    for (const [px, py] of pockets) {
      ctx.fillStyle = "#120d0a";
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aim line
    const st = carromState.striker;
    if (!carromState.moving) {
      const rad = ((Number(angleInput?.value || 0) - 90) * Math.PI) / 180;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(18, 14, 6, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x + Math.cos(rad) * 150, st.y + Math.sin(rad) * 150);
      ctx.stroke();
      ctx.restore();
    }

    // Pieces
    for (const p of carromState.pieces) {
      if (p.pocketed) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.type === "white" ? "#f5f1e8" : p.type === "black" ? "#1c1c20" : "#e84a7f";
      ctx.fill();
      ctx.strokeStyle = p.type === "queen" ? "#ffe699" : "#9e7b23";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Striker
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fillStyle = "#f5d061";
    ctx.fill();
    ctx.strokeStyle = "#5c3b1d";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  function step() {
    if (!carromState.moving) {
      draw();
      return;
    }
    const W = canvas.width;
    const min = 34;
    const max = W - 34;
    const pockets = [
      [34, 34],
      [W - 34, 34],
      [34, W - 34],
      [W - 34, W - 34]
    ];
    const all = [carromState.striker, ...carromState.pieces.filter((p) => !p.pocketed)];
    let anyMoving = false;

    for (const obj of all) {
      obj.x += obj.vx;
      obj.y += obj.vy;
      obj.vx *= 0.985;
      obj.vy *= 0.985;
      if (Math.hypot(obj.vx, obj.vy) < 0.14) { obj.vx = 0; obj.vy = 0; }
      else anyMoving = true;

      if (obj.x < min) { obj.x = min; obj.vx = Math.abs(obj.vx) * 0.85; }
      if (obj.x > max) { obj.x = max; obj.vx = -Math.abs(obj.vx) * 0.85; }
      if (obj.y < min) { obj.y = min; obj.vy = Math.abs(obj.vy) * 0.85; }
      if (obj.y > max) { obj.y = max; obj.vy = -Math.abs(obj.vy) * 0.85; }
    }

    // Elastic collisions
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap; a.y -= ny * overlap;
          b.x += nx * overlap; b.y += ny * overlap;
          const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (p > 0) {
            a.vx -= p * nx; a.vy -= p * ny;
            b.vx += p * nx; b.vy += p * ny;
          }
        }
      }
    }

    // Pocket detection (White=+20, Black=+10, Queen=+50, Striker=-50 foul)
    for (const p of carromState.pieces) {
      if (p.pocketed) continue;
      if (pockets.some(([px, py]) => Math.hypot(p.x - px, p.y - py) < 18)) {
        p.pocketed = true;
        p.vx = 0; p.vy = 0;
        const pts = p.type === "white" ? CARROM_SCORING.white : p.type === "black" ? CARROM_SCORING.black : CARROM_SCORING.queen;
        state.carrom[p.type] += 1;
        state.carrom.score += pts;
        state.carrom.status = `Pocketed ${p.type.toUpperCase()} (+${pts})!`;
        syncUi();
      }
    }

    if (pockets.some(([px, py]) => Math.hypot(carromState.striker.x - px, carromState.striker.y - py) < 18)) {
      state.carrom.fouls += 1;
      state.carrom.score += CARROM_SCORING.foulPenalty;
      state.carrom.status = `Striker pocketed! Foul (${CARROM_SCORING.foulPenalty}).`;
      carromState.striker.x = 64 + ((Number(posInput?.value || 50) - 18) / 64) * (W - 128);
      carromState.striker.y = W - 64;
      carromState.striker.vx = 0;
      carromState.striker.vy = 0;
      syncUi();
    }

    if (!anyMoving) {
      carromState.moving = false;
      carromState.striker.y = W - 64;
      carromState.striker.x = 64 + ((Number(posInput?.value || 50) - 18) / 64) * (W - 128);
    }

    draw();
    if (carromState.moving) requestAnimationFrame(step);
  }

  posInput?.addEventListener("input", () => {
    if (carromState.moving) return;
    const pct = Number(posInput.value);
    state.carrom.strikerPct = pct;
    carromState.striker.x = 64 + ((pct - 18) / 64) * (canvas.width - 128);
    draw();
  });

  angleInput?.addEventListener("input", () => {
    state.carrom.angleDeg = Number(angleInput.value);
    draw();
  });

  strikeBtn?.addEventListener("click", () => {
    if (carromState.moving) return;
    const rad = ((Number(angleInput?.value || 0) - 90) * Math.PI) / 180;
    carromState.striker.vx = Math.cos(rad) * 10.5;
    carromState.striker.vy = Math.sin(rad) * 10.5;
    carromState.moving = true;
    state.carrom.status = "Striker launched!";
    syncUi();
    requestAnimationFrame(step);
  });

  resetBtn?.addEventListener("click", () => {
    resetCarromState();
    state.carrom = { white: 0, black: 0, queen: 0, fouls: 0, score: 0, strikerPct: 50, angleDeg: 0, status: "Board reset. Aim & strike!" };
    if (posInput) posInput.value = "50";
    if (angleInput) angleInput.value = "0";
    syncUi();
    draw();
  });

  draw();
}

function resetCarromState() {
  const cx = 180;
  const cy = 180;
  const pieces = [{ x: cx, y: cy, vx: 0, vy: 0, r: 9.5, type: "queen", pocketed: false }];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    pieces.push({
      x: cx + Math.cos(a) * 23,
      y: cy + Math.sin(a) * 23,
      vx: 0, vy: 0, r: 9.5,
      type: i % 2 === 0 ? "white" : "black",
      pocketed: false
    });
  }
  carromState = {
    striker: { x: 180, y: 296, vx: 0, vy: 0, r: 12 },
    pieces,
    moving: false
  };
}

function renderLudoScreen() {
  return `
    <div class="section-head">
      <h2 class="section-title">LUDO ARENA</h2>
      <span class="pill">CLASSIC BOARD</span>
    </div>
    <div class="card stack" style="padding:0;overflow:hidden">
      <img src="/assets/ludo.jpg" alt="Ludo Arena artwork" style="width:100%;height:190px;object-fit:cover" />
      <div class="stack" style="padding:14px">
        <div class="row">
          <strong>Royal Ludo Classic</strong>
          <span class="pill">4-PLAYER &bull; 1V1</span>
        </div>
        <p class="sec" style="margin:0">Fair skill-based Ludo tournament rooms with coin-based entries, live slot tracking, and idempotent auto-refunds when rooms are unfilled.</p>
        <div class="list-row">
          <div>
            <strong>Upcoming Room</strong>
            <div class="muted">Opens dynamically from Admin panel</div>
          </div>
          <span class="pill">${COIN_SVG} 0 ENTRY</span>
        </div>
      </div>
    </div>
  `;
}

function renderSnakesScreen(state) {
  const sn = state.snakes || { pos: 1, lastRoll: "-", note: "Roll the dice to climb!" };
  return `
    <div class="section-head">
      <h2 class="section-title">SNAKES &amp; LADDERS</h2>
      <span class="pill">QUICK DUEL</span>
    </div>
    <div class="card stack" style="padding:0;overflow:hidden">
      <img src="/assets/snakes.jpg" alt="Snakes and Ladders artwork" style="width:100%;height:170px;object-fit:cover" />
      <div class="stack" style="padding:14px">
        <div class="row">
          <div>
            <div class="muted">SQUARE</div>
            <div id="snakes-pos" style="font-size:28px;font-weight:800;color:var(--gold-hi)">${sn.pos} / 100</div>
          </div>
          <div style="text-align:right">
            <div class="muted">LAST ROLL</div>
            <div id="snakes-roll" style="font-size:28px;font-weight:800">${sn.lastRoll}</div>
          </div>
        </div>
        <div class="progress-bar"><div id="snakes-bar" class="progress-fill" style="width:${sn.pos}%"></div></div>
        <p id="snakes-note" class="sec" style="margin:0">${escapeHtml(sn.note)}</p>
        <div class="grid-2">
          <button id="snakes-roll-btn" class="btn-gold" type="button">ROLL DICE</button>
          <button id="snakes-reset-btn" class="btn-outline" type="button">RESET</button>
        </div>
      </div>
    </div>
  `;
}

export function mountSnakesControls(state) {
  const rollBtn = document.getElementById("snakes-roll-btn");
  const resetBtn = document.getElementById("snakes-reset-btn");
  if (!rollBtn) return;

  const ladders = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 63: 81, 71: 91 };
  const snakes = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 99: 78 };

  const sync = () => {
    document.getElementById("snakes-pos").textContent = `${state.snakes.pos} / 100`;
    document.getElementById("snakes-roll").textContent = String(state.snakes.lastRoll);
    document.getElementById("snakes-bar").style.width = `${state.snakes.pos}%`;
    document.getElementById("snakes-note").textContent = state.snakes.note;
  };

  rollBtn.addEventListener("click", () => {
    const roll = 1 + Math.floor(Math.random() * 6);
    let next = state.snakes.pos + roll;
    let note = `Rolled ${roll}. Moved to ${Math.min(100, next)}.`;
    if (next > 100) {
      next = state.snakes.pos;
      note = `Rolled ${roll}. Need exact roll to reach 100!`;
    } else if (ladders[next]) {
      note = `Rolled ${roll}! Ladder climb ${next} → ${ladders[next]}!`;
      next = ladders[next];
    } else if (snakes[next]) {
      note = `Rolled ${roll}! Snake bite ${next} → ${snakes[next]}.`;
      next = snakes[next];
    } else if (next === 100) {
      note = `Rolled ${roll}! ROYAL VICTORY at square 100!`;
    }
    state.snakes = { pos: next, lastRoll: roll, note };
    sync();
  });

  resetBtn?.addEventListener("click", () => {
    state.snakes = { pos: 1, lastRoll: "-", note: "Roll the dice to climb!" };
    sync();
  });
}

function renderFreeFireScreen(state) {
  const selectedMode = state.ffMode || "mode_1";
  const selectedTab = state.ffTab || "UPCOMING";
  const modeLabel = FREE_FIRE_MODES.find((m) => m.id === selectedMode)?.label || "Mode 1";
  return `
    <div class="section-head">
      <h2 class="section-title">FREE FIRE MODES</h2>
      <span class="pill">IST &bull; ROOM ID 5M</span>
    </div>
    <div class="ff-modes-grid">
      ${FREE_FIRE_MODES.map((m) => `
        <button class="ff-mode-tile ${m.id === selectedMode ? "active" : ""}" data-ff-mode="${m.id}" type="button">
          <span class="muted">MODE ${m.index}</span>
          <strong style="font-size:13.5px;color:${m.id === selectedMode ? "var(--gold-hi)" : "var(--text)"}">${escapeHtml(m.label)}</strong>
        </button>
      `).join("")}
    </div>
    <div class="tabs">
      ${["UPCOMING", "ONGOING", "COMPLETED"].map((t) => `
        <button class="tab-btn ${selectedTab === t ? "active" : ""}" data-ff-tab="${t}" type="button">${t}</button>
      `).join("")}
    </div>
    <div class="card stack">
      <div class="row">
        <strong>${escapeHtml(modeLabel)} &bull; ${selectedTab}</strong>
        <span class="pill">${COIN_SVG} COINS</span>
      </div>
      <p class="sec" style="margin:0">Room ID &amp; Password unlock 5 minutes before scheduled IST start time ONLY for players who joined and paid entry coins. Unfilled matches auto-refund once.</p>
      <div class="alert alert-info">No ${selectedTab.toLowerCase()} matches published yet for ${escapeHtml(modeLabel)}. Admins/Hosts can publish matches inside the Host Controls panel.</div>
    </div>
  `;
}
