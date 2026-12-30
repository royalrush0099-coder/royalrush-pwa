import {
  COIN_SVG,
  FREE_FIRE_MODES,
  escapeHtml,
  formatIstDateTime,
  getStaffAccessMode,
  isFullAdminOrOwner
} from "./constants.js";
import {
  adminFetchProfiles,
  callAdminRpc,
  deletePromoCode,
  fetchPromoCodes,
  getSupabaseConfig,
  savePromoCode
} from "./supabase.js";

export function renderAdminScreen(state) {
  const mode = getStaffAccessMode(state.profile);
  if (mode === "PLAYER") {
    return `
      <div class="card stack">
        <h2 class="section-title">ACCESS DENIED</h2>
        <div class="alert alert-error">This route is restricted to verified Admin, Owner, or Host accounts.</div>
        <button class="btn-gold" data-nav="/" type="button">BACK TO HOME</button>
      </div>
    `;
  }

  const fullAdmin = isFullAdminOrOwner(state.profile);
  const tab = fullAdmin ? (state.adminTab || "players") : "freefire";

  return `
    <div class="section-head">
      <h2 class="section-title">${fullAdmin ? "ADMIN DASHBOARD" : "HOST FREE FIRE PANEL"}</h2>
      <span class="pill">${mode}</span>
    </div>

    ${fullAdmin ? `
      <div class="tabs tabs-4">
        <button class="tab-btn ${tab === "players" ? "active" : ""}" data-admin-tab="players" type="button">PLAYERS</button>
        <button class="tab-btn ${tab === "wallets" ? "active" : ""}" data-admin-tab="wallets" type="button">WALLETS</button>
        <button class="tab-btn ${tab === "promos" ? "active" : ""}" data-admin-tab="promos" type="button">PROMOS</button>
        <button class="tab-btn ${tab === "freefire" ? "active" : ""}" data-admin-tab="freefire" type="button">FREE FIRE</button>
      </div>
    ` : `<div class="alert alert-info">HOST access is strictly limited to Free Fire match controls.</div>`}

    ${state.adminFeedback ? `<div class="alert ${state.adminFeedback.ok ? "alert-success" : "alert-error"}">${escapeHtml(state.adminFeedback.message)}</div>` : ""}

    ${tab === "players" && fullAdmin ? renderPlayersTab(state) : ""}
    ${tab === "wallets" && fullAdmin ? renderWalletsTab(state) : ""}
    ${tab === "promos" && fullAdmin ? renderPromosTab(state) : ""}
    ${tab === "freefire" ? renderHostFreeFireTab() : ""}
  `;
}

function renderPlayersTab(state) {
  const err = state.adminPlayersError;
  const rows = state.adminPlayers || [];
  return `
    <div class="row">
      <span class="sec">Live <code>public.profiles</code> Sync (${rows.length})</span>
      <button class="btn-outline btn-sm" data-admin-refresh="players" type="button">REFRESH</button>
    </div>
    ${err ? `<div class="alert alert-error">${escapeHtml(err)}</div>` : ""}
    ${state.adminLoading ? `<div class="card sec">Loading registered players from Supabase...</div>` : ""}
    ${!state.adminLoading && !err && rows.length === 0 ? `<div class="card sec">No profiles returned from Supabase yet.</div>` : ""}
    <div class="stack">
      ${rows.map((p) => {
        const suspended = p.suspendedUntilMs && p.suspendedUntilMs > Date.now();
        return `
          <div class="card stack">
            <div class="row">
              <div style="min-width:0">
                <strong>${escapeHtml(p.displayName)}</strong>
                <div class="muted" style="word-break:break-all">${escapeHtml(p.email)}</div>
                <div class="muted">${escapeHtml(p.phone)}</div>
              </div>
              <div style="text-align:right">
                <div class="pill">${COIN_SVG} ${p.coins}</div>
                <div class="muted" style="margin-top:4px">${escapeHtml(p.role)}</div>
              </div>
            </div>
            <div class="actions-wrap">
              ${p.isProtectedOwner ? `<span class="pill">OWNER</span>` : ""}
              ${p.isBanned ? `<span class="pill pill-danger">BANNED</span>` : `<span class="pill pill-success">ACTIVE</span>`}
              ${suspended ? `<span class="pill pill-danger">SUSPENDED</span>` : ""}
              ${p.forceSignOut ? `<span class="pill pill-danger">FORCE OUT</span>` : ""}
              ${p.withdrawFrozen ? `<span class="pill pill-danger">WD FROZEN</span>` : ""}
            </div>
            ${p.isBanned && p.bannedReason ? `<div class="muted">Reason: ${escapeHtml(p.bannedReason)}</div>` : ""}
            ${suspended ? `<div class="muted">Until: ${escapeHtml(formatIstDateTime(p.suspendedUntilMs))}</div>` : ""}
            ${p.isProtectedOwner ? `<div class="muted">Primary owner account is protected from lockouts.</div>` : `
              <div class="actions-wrap">
                <button class="btn-outline btn-sm" data-player-action="ban" data-player-id="${p.id}" data-banned="${p.isBanned ? "1" : "0"}" type="button">${p.isBanned ? "UNBAN" : "BAN"}</button>
                <button class="btn-outline btn-sm" data-player-action="suspend" data-player-id="${p.id}" type="button">SUSPEND</button>
                <button class="btn-outline btn-sm" data-player-action="force_out" data-player-id="${p.id}" data-flag="${p.forceSignOut ? "1" : "0"}" type="button">${p.forceSignOut ? "CLEAR OUT" : "FORCE OUT"}</button>
                <button class="btn-outline btn-sm" data-player-action="role" data-player-id="${p.id}" data-role="${escapeHtml(p.role)}" type="button">ROLE</button>
                <button class="btn-outline btn-sm" data-player-action="freeze" data-player-id="${p.id}" data-flag="${p.withdrawFrozen ? "1" : "0"}" type="button">${p.withdrawFrozen ? "UNFREEZE WD" : "FREEZE WD"}</button>
                <button class="btn-outline btn-sm" data-player-action="coins" data-player-id="${p.id}" type="button">ADJUST COINS</button>
                <button class="btn-danger btn-sm" data-player-action="reverse_bonus" data-player-id="${p.id}" type="button">REVERSE BONUS</button>
              </div>
            `}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderWalletsTab(state) {
  const rows = state.adminPlayers || [];
  const selectedId = state.walletTargetId || rows[0]?.id || "";
  return `
    <div class="card stack">
      <strong>Wallet Manager (Synced to <code>public.profiles</code>)</strong>
      ${rows.length === 0 ? `<div class="alert alert-info">Load players first from the Players tab.</div>` : `
        <div class="field">
          <label for="wm-player">Player</label>
          <select id="wm-player" class="select">
            ${rows.map((p) => `<option value="${p.id}" ${p.id === selectedId ? "selected" : ""}>${escapeHtml(p.displayName)} (${escapeHtml(p.email)}) — ${p.coins} Coins</option>`).join("")}
          </select>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="wm-bucket">Direction / Bucket</label>
            <select id="wm-bucket" class="select">
              <option value="DEPOSIT_CREDIT">Credit Coins (+)</option>
              <option value="DEPOSIT_DEBIT">Debit Coins (-)</option>
              <option value="WINNING_CREDIT">Credit Winnings (+)</option>
              <option value="WINNING_DEBIT">Debit Winnings (-)</option>
            </select>
          </div>
          <div class="field">
            <label for="wm-amount">Coins</label>
            <input id="wm-amount" class="input" type="number" min="1" placeholder="e.g. 50" />
          </div>
        </div>
        <div class="field">
          <label for="wm-reason">Reason</label>
          <input id="wm-reason" class="input" type="text" placeholder="Admin adjustment note" />
        </div>
        <button id="wm-submit-btn" class="btn-gold" type="button">APPLY WALLET UPDATE</button>
      `}
    </div>
  `;
}

function renderPromosTab(state) {
  const editing = state.promoEdit || {};
  const list = state.adminPromos || [];
  return `
    <div class="card stack">
      <strong>${editing.id ? "Edit Promo Code" : "Create Referral Promo Code"}</strong>
      <div class="grid-2">
        <div class="field">
          <label for="pm-code">Code (auto-uppercase)</label>
          <input id="pm-code" class="input" type="text" placeholder="ROYAL50" value="${escapeHtml(editing.code || "")}" />
        </div>
        <div class="field">
          <label for="pm-reward">Reward Coins (&gt; 0)</label>
          <input id="pm-reward" class="input" type="number" min="1" placeholder="50" value="${editing.rewardCoins || ""}" />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="pm-max">Max Uses (optional)</label>
          <input id="pm-max" class="input" type="number" min="1" placeholder="Unlimited" value="${editing.maxUses ?? ""}" />
        </div>
        <div class="field">
          <label for="pm-per-user">Per-User Limit</label>
          <input id="pm-per-user" class="input" type="number" min="1" value="${editing.perUserLimit || 1}" />
        </div>
      </div>
      <div class="field">
        <label for="pm-expiry">Expiry Date (optional)</label>
        <input id="pm-expiry" class="input" type="date" value="${editing.expiresAt ? String(editing.expiresAt).slice(0, 10) : ""}" />
      </div>
      <div class="grid-2">
        <button id="pm-save-btn" class="btn-gold" type="button">${editing.id ? "UPDATE CODE" : "CREATE CODE"}</button>
        ${editing.id ? `<button id="pm-cancel-btn" class="btn-outline" type="button">CANCEL</button>` : `<button class="btn-outline" data-admin-refresh="promos" type="button">REFRESH</button>`}
      </div>
    </div>

    <div class="stack">
      ${list.length === 0 ? `<div class="card sec">No promo codes created yet.</div>` : list.map((p) => `
        <div class="card stack">
          <div class="row">
            <div>
              <strong style="color:var(--gold-hi);letter-spacing:0.08em">${escapeHtml(p.code)}</strong>
              <div class="muted">Reward: +${p.rewardCoins} Coins &bull; Uses: ${p.currentUses}${p.maxUses ? `/${p.maxUses}` : ""} &bull; Limit/user: ${p.perUserLimit}</div>
              ${p.expiresAt ? `<div class="muted">Expires: ${escapeHtml(String(p.expiresAt).slice(0, 10))}</div>` : ""}
            </div>
            <span class="pill ${p.isActive ? "pill-success" : "pill-danger"}">${p.isActive ? "ACTIVE" : "DISABLED"}</span>
          </div>
          <div class="actions-wrap">
            <button class="btn-outline btn-sm" data-promo-edit="${p.id}" type="button">EDIT</button>
            <button class="btn-outline btn-sm" data-promo-toggle="${p.id}" data-active="${p.isActive ? "1" : "0"}" type="button">${p.isActive ? "DISABLE" : "ENABLE"}</button>
            <button class="btn-danger btn-sm" data-promo-del="${p.id}" type="button">DELETE</button>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function renderHostFreeFireTab() {
  return `
    <div class="card stack">
      <strong>Free Fire Match Controls</strong>
      <p class="sec" style="margin:0">Hosts &amp; Admins manage Free Fire rooms, publish Room ID &amp; Password (auto-revealed 5 min before IST start), award winners, and trigger single idempotent refunds for unfilled rooms.</p>
      <div class="ff-modes-grid">
        ${FREE_FIRE_MODES.slice(0, 4).map((m) => `
          <div class="list-row">
            <div>
              <div class="muted">MODE ${m.index}</div>
              <strong>${escapeHtml(m.label)}</strong>
            </div>
            <span class="pill">READY</span>
          </div>
        `).join("")}
      </div>
      <button class="btn-gold" data-nav="/games/freefire" type="button">OPEN FREE FIRE MODES</button>
    </div>
  `;
}

export async function loadAdminData(state, render) {
  const cfg = getSupabaseConfig();
  const token = state.session?.accessToken;
  if (!isFullAdminOrOwner(state.profile)) return;

  state.adminLoading = true;
  render();

  if (cfg.valid && token) {
    const res = await adminFetchProfiles(cfg, token);
    if (res.ok) {
      state.adminPlayers = res.rows;
      state.adminPlayersError = null;
    } else {
      state.adminPlayers = [];
      state.adminPlayersError = `Supabase profiles fetch failed — ${res.message}`;
    }
  } else {
    state.adminPlayersError = cfg.reason || "Not signed in to Supabase.";
  }

  const promos = await fetchPromoCodes(cfg, token);
  state.adminPromos = promos.items || [];
  state.adminLoading = false;
  render();
}

export function bindAdminEvents(state, render) {
  const cfg = getSupabaseConfig();
  const token = state.session?.accessToken;

  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.adminTab = btn.dataset.adminTab;
      state.adminFeedback = null;
      render();
    });
  });

  document.querySelectorAll("[data-admin-refresh]").forEach((btn) => {
    btn.addEventListener("click", () => loadAdminData(state, render));
  });

  document.querySelectorAll("[data-player-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const action = btn.dataset.playerAction;
      const userId = btn.dataset.playerId;

      if (action === "coins") {
        state.walletTargetId = userId;
        state.adminTab = "wallets";
        render();
        return;
      }

      if (!cfg.valid || !token) return;
      let res;
      if (action === "ban") {
        const currentlyBanned = btn.dataset.banned === "1";
        const reason = currentlyBanned ? "" : (prompt("Ban reason (shown to player):", "Violation of fair play rules") ?? "");
        if (!currentlyBanned && !reason.trim()) return;
        res = await callAdminRpc(cfg, token, "admin_set_player_ban", {
          p_target_user_id: userId,
          p_is_banned: !currentlyBanned,
          p_reason: reason.trim() || null
        });
      } else if (action === "suspend") {
        const hrsStr = prompt("Suspend for how many hours? (Enter 0 to clear suspension)", "24");
        if (hrsStr === null) return;
        const hrs = Math.max(0, Number(hrsStr) || 0);
        const until = hrs > 0 ? new Date(Date.now() + hrs * 3600_000).toISOString() : null;
        res = await callAdminRpc(cfg, token, "admin_set_player_suspension", {
          p_target_user_id: userId,
          p_suspended_until: until,
          p_reason: hrs > 0 ? `Suspended for ${hrs}h by admin.` : null
        });
      } else if (action === "force_out") {
        const currently = btn.dataset.flag === "1";
        res = await callAdminRpc(cfg, token, "admin_set_force_sign_out", {
          p_target_user_id: userId,
          p_force_sign_out: !currently
        });
      } else if (action === "freeze") {
        const currently = btn.dataset.flag === "1";
        res = await callAdminRpc(cfg, token, "admin_set_withdraw_frozen", {
          p_target_user_id: userId,
          p_withdraw_frozen: !currently
        });
      } else if (action === "role") {
        const nextRole = prompt("New role: PLAYER, HOST, or ADMIN", btn.dataset.role || "PLAYER");
        if (!nextRole) return;
        const cleanRole = nextRole.trim().toUpperCase();
        if (!["PLAYER", "HOST", "ADMIN"].includes(cleanRole)) {
          state.adminFeedback = { ok: false, message: "Role must be PLAYER, HOST, or ADMIN." };
          render();
          return;
        }
        res = await callAdminRpc(cfg, token, "admin_change_player_role", {
          p_target_user_id: userId,
          p_new_role: cleanRole
        });
      } else if (action === "reverse_bonus") {
        const amt = parseInt(prompt("Bonus coins to reverse (debit > 0):", "10") || "", 10);
        if (!Number.isFinite(amt) || amt <= 0) return;
        const reason = prompt("Reason for bonus reversal:", "Reversal of promo/referral bonus") || "Bonus reversal";
        res = await callAdminRpc(cfg, token, "admin_reverse_promo_bonus", {
          p_target_user_id: userId,
          p_amount_coins: amt,
          p_reason: reason,
          p_idempotency_key: `rev_${userId}_${Date.now()}`
        });
      }

      if (res) {
        state.adminFeedback = res.ok
          ? { ok: true, message: "Player moderation action applied in Supabase." }
          : { ok: false, message: res.message };
        if (res.ok) await loadAdminData(state, render);
        else render();
      }
    });
  });

  document.getElementById("wm-submit-btn")?.addEventListener("click", async () => {
    const userId = document.getElementById("wm-player")?.value;
    const bucket = document.getElementById("wm-bucket")?.value;
    const amount = parseInt(document.getElementById("wm-amount")?.value || "", 10);
    const reason = document.getElementById("wm-reason")?.value?.trim() || "Admin wallet adjustment";
    if (!userId || !Number.isFinite(amount) || amount <= 0) {
      state.adminFeedback = { ok: false, message: "Enter a valid positive coin amount." };
      render();
      return;
    }
    const res = await callAdminRpc(cfg, token, "admin_adjust_player_wallet", {
      p_target_user_id: userId,
      p_action: bucket,
      p_amount_coins: amount,
      p_reason: reason,
      p_idempotency_key: `wm_${userId}_${Date.now()}`
    });
    state.adminFeedback = res.ok
      ? { ok: true, message: `Updated wallet (${amount} coins).` }
      : { ok: false, message: res.message };
    if (res.ok) await loadAdminData(state, render);
    else render();
  });

  document.getElementById("pm-save-btn")?.addEventListener("click", async () => {
    const editing = state.promoEdit || {};
    const expVal = document.getElementById("pm-expiry")?.value;
    const res = await savePromoCode(cfg, token, {
      id: editing.id,
      code: document.getElementById("pm-code")?.value || "",
      rewardCoins: document.getElementById("pm-reward")?.value || 0,
      maxUses: document.getElementById("pm-max")?.value || null,
      perUserLimit: document.getElementById("pm-per-user")?.value || 1,
      isActive: editing.isActive !== false,
      expiresAt: expVal ? new Date(`${expVal}T23:59:59Z`).toISOString() : null
    });
    state.adminFeedback = { ok: res.ok, message: res.message };
    if (res.ok) {
      state.promoEdit = null;
      const promos = await fetchPromoCodes(cfg, token);
      state.adminPromos = promos.items || [];
    }
    render();
  });

  document.getElementById("pm-cancel-btn")?.addEventListener("click", () => {
    state.promoEdit = null;
    render();
  });

  document.querySelectorAll("[data-promo-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.promoEdit = (state.adminPromos || []).find((p) => p.id === btn.dataset.promoEdit) || null;
      render();
    });
  });

  document.querySelectorAll("[data-promo-toggle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = (state.adminPromos || []).find((p) => p.id === btn.dataset.promoToggle);
      if (!item) return;
      await savePromoCode(cfg, token, { ...item, isActive: btn.dataset.active !== "1" });
      const promos = await fetchPromoCodes(cfg, token);
      state.adminPromos = promos.items || [];
      render();
    });
  });

  document.querySelectorAll("[data-promo-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this promo code?")) return;
      await deletePromoCode(cfg, token, btn.dataset.promoDel);
      const promos = await fetchPromoCodes(cfg, token);
      state.adminPromos = promos.items || [];
      state.adminFeedback = { ok: true, message: "Promo code deleted." };
      render();
    });
  });
}
