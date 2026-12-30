import {
  COIN_SVG,
  DEFAULT_COINS,
  GAMES_CATALOG,
  HOME_BANNERS,
  REFERRAL_TIERS,
  detectEmailTypo,
  escapeHtml,
  getAccessBlockReason,
  getStaffAccessMode,
  isAdminPanelVisible,
  resolveRoleHomeRoute
} from "./constants.js";
import {
  clearStoredSession,
  createAccount,
  fetchMyProfile,
  getSupabaseConfig,
  loadStoredSession,
  redeemPromoCode,
  refreshSessionIfNeeded,
  signInWithEmail,
  signOutRemote
} from "./supabase.js";
import { getCurrentRoute, navigateTo } from "./router.js";
import { mountCarromCanvas, mountSnakesControls, renderGameScreen } from "./games.js";
import { bindAdminEvents, loadAdminData, renderAdminScreen } from "./admin.js";

const state = {
  route: getCurrentRoute(),
  session: null,
  profile: null,
  authTab: "signin",
  authError: null,
  authInfo: null,
  authBusy: false,
  bannerIndex: 0,
  statusTab: "ONGOING",
  ffMode: "mode_1",
  ffTab: "UPCOMING",
  drawerOpen: false,
  promoModalOpen: false,
  promoMessage: null,
  adminTab: "players",
  adminPlayers: [],
  adminPlayersError: null,
  adminPromos: [],
  adminLoading: false,
  adminFeedback: null,
  promoEdit: null,
  walletTargetId: null,
  carrom: null,
  snakes: { pos: 1, lastRoll: "-", note: "Roll the dice to climb!" }
};

const appEl = document.getElementById("app");
const splashEl = document.getElementById("splash");
let bannerTimer = null;
let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  render();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  render();
});

function registerServiceWorker() {
  const canUseSw =
    "serviceWorker" in navigator &&
    (location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1");
  if (!canUseSw) return;

  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
    .then((reg) => reg.update().catch(() => {}))
    .catch(() => {});
}

async function boot() {
  registerServiceWorker();
  const minSplash = new Promise((r) => setTimeout(r, 950));
  const stored = loadStoredSession();
  const cfg = getSupabaseConfig();

  if (stored && cfg.valid) {
    const refreshed = await refreshSessionIfNeeded(stored);
    if (refreshed) {
      const profile = await fetchMyProfile(cfg, refreshed.accessToken, {
        id: refreshed.userId,
        email: refreshed.email,
        fullName: refreshed.fullName,
        phone: refreshed.phone
      });
      const block = getAccessBlockReason(profile);
      if (block) {
        await signOutRemote(cfg, refreshed.accessToken);
        clearStoredSession();
        state.authError = block;
      } else {
        state.session = refreshed;
        state.profile = profile;
      }
    }
  } else if (stored) {
    state.session = stored;
    state.profile = {
      id: stored.userId,
      email: stored.email,
      fullName: stored.fullName,
      phone: stored.phone,
      role: stored.role || "PLAYER",
      isAdmin: Boolean(stored.isAdmin),
      coins: DEFAULT_COINS,
      isBanned: false,
      withdrawFrozen: false
    };
  }

  await minSplash;
  splashEl?.classList.add("hide");
  appEl.hidden = false;

  if (!state.session) {
    navigateTo("/auth", { replace: true });
  } else {
    const current = getCurrentRoute();
    if (current === "/auth") {
      navigateTo(resolveRoleHomeRoute(state.profile), { replace: true });
    } else if (current === "/admin" && !isAdminPanelVisible(state.profile)) {
      navigateTo("/", { replace: true });
    }
  }

  state.route = getCurrentRoute();
  startBannerLoop();
  render();
  if (state.route === "/admin" && isAdminPanelVisible(state.profile)) {
    loadAdminData(state, render);
  }
}

function startBannerLoop() {
  if (bannerTimer) clearInterval(bannerTimer);
  bannerTimer = setInterval(() => {
    if (state.route !== "/" || !state.session) return;
    state.bannerIndex = (state.bannerIndex + 1) % HOME_BANNERS.length;
    document.querySelectorAll(".banner-slide").forEach((el, i) => {
      el.classList.toggle("active", i === state.bannerIndex);
    });
    document.querySelectorAll(".banner-dot").forEach((el, i) => {
      el.classList.toggle("active", i === state.bannerIndex);
    });
  }, 4200);
}

function guardRoute(route) {
  if (!state.session && route !== "/auth") return "/auth";
  if (state.session && route === "/auth") return resolveRoleHomeRoute(state.profile);
  if (route === "/admin" && !isAdminPanelVisible(state.profile)) return "/";
  return route;
}

window.addEventListener("popstate", () => {
  state.route = guardRoute(getCurrentRoute());
  state.drawerOpen = false;
  render();
  if (state.route === "/admin" && isAdminPanelVisible(state.profile)) loadAdminData(state, render);
});

window.addEventListener("rr:route", (e) => {
  const next = guardRoute(e.detail || getCurrentRoute());
  if (next !== e.detail) window.history.replaceState({}, "", next);
  state.route = next;
  state.drawerOpen = false;
  render();
  if (state.route === "/admin" && isAdminPanelVisible(state.profile)) loadAdminData(state, render);
});

function renderTopbar() {
  const coins = Math.max(0, Number(state.profile?.coins ?? DEFAULT_COINS) || 0);
  return `
    <header class="topbar">
      <div class="brand-group">
        <button class="icon-btn" id="open-drawer-btn" aria-label="Open menu" type="button">&#9776;</button>
        <img src="/assets/logo.png" alt="ROYALRUSH logo" class="brand-logo" />
        <span class="brand-wordmark">ROYALRUSH</span>
      </div>
      <div class="topbar-actions">
        <button class="coin-pill" data-nav="/wallet" type="button" aria-label="Open wallet with ${coins} coins">
          ${COIN_SVG}<span>${coins}</span>
        </button>
      </div>
    </header>
  `;
}

function renderBottomNav() {
  const r = state.route;
  const active = (path) => (r === path ? "active" : "");
  return `
    <nav class="bottom-nav" aria-label="Primary navigation">
      <button class="nav-item ${active("/")}" data-nav="/" type="button">
        <span>&#8962;</span><span>Home</span>
      </button>
      <button class="nav-item ${active("/wallet")}" data-nav="/wallet" type="button">
        <span>&#128176;</span><span>Wallet</span>
      </button>
      <button class="nav-item ${active("/leaderboard")}" data-nav="/leaderboard" type="button">
        <span>&#127942;</span><span>Leaders</span>
      </button>
      <button class="nav-item ${active("/profile")}" data-nav="/profile" type="button">
        <span>&#128100;</span><span>Profile</span>
      </button>
    </nav>
  `;
}

function renderDrawer() {
  if (!state.drawerOpen) return "";
  const showAdmin = isAdminPanelVisible(state.profile);
  const mode = getStaffAccessMode(state.profile);
  return `
    <div class="backdrop backdrop-left" id="drawer-backdrop">
      <aside class="drawer" aria-label="Navigation menu">
        <div class="row">
          <div class="brand-group">
            <img src="/assets/logo.png" alt="ROYALRUSH crest" class="brand-logo" />
            <div>
              <div class="brand-wordmark">ROYALRUSH</div>
              <div class="muted">${escapeHtml(state.profile?.email || "")}</div>
            </div>
          </div>
          <button class="icon-btn" id="close-drawer-btn" aria-label="Close menu" type="button">&times;</button>
        </div>
        <button class="drawer-item" data-nav="/" type="button">&#8962; Home Arena</button>
        <button class="drawer-item" data-nav="/games/carrom" type="button">&#127919; Carrom (20/10/-50)</button>
        <button class="drawer-item" data-nav="/games/freefire" type="button">&#128293; Free Fire Modes</button>
        <button class="drawer-item" data-nav="/wallet" type="button">${COIN_SVG} My Wallet (${state.profile?.coins ?? 0})</button>
        <button class="drawer-item" data-nav="/leaderboard" type="button">&#127942; Leaderboard</button>
        <button class="drawer-item" data-nav="/notifications" type="button">&#128276; Notifications</button>
        <button class="drawer-item gold" id="drawer-promo-btn" type="button">&#127873; Promo Code</button>
        <button class="drawer-item" id="drawer-install-btn" type="button">&#11015; ${deferredInstallPrompt ? "Install App" : "Web App &amp; Install Page"}</button>
        ${showAdmin ? `<button class="drawer-item gold" data-nav="/admin" type="button">&#128737; ${mode === "HOST" ? "HOST FREE FIRE PANEL" : "ADMIN / HOST PANEL"}</button>` : ""}
        <div style="margin-top:auto"></div>
        <button class="btn-danger" id="drawer-signout-btn" style="width:100%" type="button">SIGN OUT / SWITCH ACCOUNT</button>
      </aside>
    </div>
  `;
}

function renderPromoModal() {
  if (!state.promoModalOpen) return "";
  return `
    <div class="backdrop" id="promo-backdrop">
      <div class="modal-sheet" role="dialog" aria-label="Redeem Promo Code">
        <div class="row">
          <h3 class="section-title">REDEEM PROMO CODE</h3>
          <button class="icon-btn" id="close-promo-btn" aria-label="Close promo code dialog" type="button">&times;</button>
        </div>
        <p class="sec" style="margin:0">Enter an Admin-configured referral promo code to credit coins directly to your wallet.</p>
        ${state.promoMessage ? `<div class="alert ${state.promoMessage.ok ? "alert-success" : "alert-error"}">${escapeHtml(state.promoMessage.text)}</div>` : ""}
        <div class="field">
          <label for="promo-input">Promo Code</label>
          <input id="promo-input" class="input" type="text" placeholder="e.g. ROYAL50" autocapitalize="characters" />
        </div>
        <button class="btn-gold" id="promo-redeem-btn" type="button">REDEEM COINS</button>
      </div>
    </div>
  `;
}

function renderAuthScreen() {
  const cfg = getSupabaseConfig();
  return `
    <div class="auth-wrap">
      <div class="auth-hero">
        <img src="/assets/logo.png" alt="ROYALRUSH official crest" />
        <h1 class="splash-title" style="font-size:26px">ROYALRUSH</h1>
        <p class="muted" style="margin:0;letter-spacing:0.14em">SKILL TOURNAMENT ARENA</p>
      </div>

      ${!cfg.valid ? `<div class="alert alert-error">${escapeHtml(cfg.reason)}</div>` : ""}
      ${state.authError ? `<div class="alert alert-error">${escapeHtml(state.authError)}</div>` : ""}
      ${state.authInfo ? `<div class="alert alert-success">${escapeHtml(state.authInfo)}</div>` : ""}

      <div class="card stack">
        <div class="tabs tabs-2">
          <button class="tab-btn ${state.authTab === "signin" ? "active" : ""}" data-auth-tab="signin" type="button">SIGN IN</button>
          <button class="tab-btn ${state.authTab === "signup" ? "active" : ""}" data-auth-tab="signup" type="button">CREATE ACCOUNT</button>
        </div>

        ${state.authTab === "signin" ? `
          <form id="signin-form" class="stack" novalidate>
            <div class="field">
              <label for="si-email">Email</label>
              <input id="si-email" class="input" type="email" autocomplete="email" placeholder="you@gmail.com" required />
              <p id="si-typo" class="field-hint" hidden></p>
            </div>
            <div class="field">
              <label for="si-pass">Password</label>
              <input id="si-pass" class="input" type="password" autocomplete="current-password" placeholder="Enter password" required />
            </div>
            <button class="btn-gold" type="submit" ${state.authBusy ? "disabled" : ""}>${state.authBusy ? "SIGNING IN..." : "SIGN IN"}</button>
          </form>
        ` : `
          <form id="signup-form" class="stack" novalidate>
            <div class="field">
              <label for="su-name">Full Name</label>
              <input id="su-name" class="input" type="text" autocomplete="name" placeholder="Your display name" required />
            </div>
            <div class="field">
              <label for="su-email">Email</label>
              <input id="su-email" class="input" type="email" autocomplete="email" placeholder="you@gmail.com" required />
              <p id="su-typo" class="field-hint" hidden></p>
            </div>
            <div class="field">
              <label for="su-phone">Mobile Number (+91)</label>
              <input id="su-phone" class="input" type="tel" autocomplete="tel" placeholder="10-digit Indian mobile" required />
            </div>
            <div class="field">
              <label for="su-pass">Password (min 6 chars)</label>
              <input id="su-pass" class="input" type="password" autocomplete="new-password" placeholder="Minimum 6 characters" required />
            </div>
            <div class="field">
              <label for="su-ref">Referral Code (Optional)</label>
              <input id="su-ref" class="input" type="text" placeholder="Optional" autocapitalize="characters" />
            </div>
            <button class="btn-gold" type="submit" ${state.authBusy ? "disabled" : ""}>${state.authBusy ? "CREATING ACCOUNT..." : "CREATE ACCOUNT"}</button>
            <p class="muted" style="margin:0;text-align:center">New accounts start with ${COIN_SVG} 0 Coins. Use a Promo Code for bonus coins.</p>
          </form>
        `}
      </div>
    </div>
  `;
}

function renderHomeScreen() {
  return `
    <div class="notice-strip" aria-label="Announcement marquee">
      <span class="notice-badge">NOTICE</span>
      <div class="marquee-track">
        <span class="marquee-text">Welcome to ROYALRUSH! Redeem Admin Promo Codes in Profile or Menu to earn bonus coins &bull; Room IDs unlock 5 mins before IST start time &bull; Fair play enforced.</span>
      </div>
    </div>

    <div class="banner-carousel" role="region" aria-label="Featured banners">
      ${HOME_BANNERS.map((b, i) => `
        <div class="banner-slide ${i === state.bannerIndex ? "active" : ""}" data-nav="${b.route}">
          <img src="${b.art}" alt="${escapeHtml(b.headline)}" />
          <div class="banner-overlay">
            <span class="banner-badge">${escapeHtml(b.badge)}</span>
            <div class="banner-title">${escapeHtml(b.title)}</div>
            <div class="banner-headline">${escapeHtml(b.headline)}</div>
            <div class="banner-sub">${escapeHtml(b.subtitle)}</div>
          </div>
        </div>
      `).join("")}
    </div>
    <div class="banner-dots">
      ${HOME_BANNERS.map((_, i) => `<button class="banner-dot ${i === state.bannerIndex ? "active" : ""}" data-banner-dot="${i}" aria-label="Banner ${i + 1}" type="button"></button>`).join("")}
    </div>

    <div class="section-head">
      <h2 class="section-title">GAMES ARENA</h2>
      <span class="muted">4 GAMES</span>
    </div>
    <div class="games-grid">
      ${GAMES_CATALOG.map((g) => `
        <button class="game-card" data-nav="${g.route}" type="button">
          <img src="${g.art}" alt="${escapeHtml(g.title)}" />
          <div class="game-card-body">
            <div class="game-card-title">${escapeHtml(g.title)}</div>
            ${g.subtitle ? `<div class="game-card-sub">${escapeHtml(g.subtitle)}</div>` : ""}
          </div>
        </button>
      `).join("")}
    </div>

    <div class="section-head">
      <h2 class="section-title">MY TOURNAMENTS</h2>
    </div>
    <div class="tabs">
      ${["UPCOMING", "ONGOING", "COMPLETED"].map((t) => `
        <button class="tab-btn ${state.statusTab === t ? "active" : ""}" data-status-tab="${t}" type="button">${t}</button>
      `).join("")}
    </div>
    <div class="card">
      <div class="sec">No ${state.statusTab.toLowerCase()} matches joined yet. Open Ludo, Carrom, Snakes &amp; Ladders, or Free Fire to explore rooms.</div>
    </div>

    <div class="card card-elevated stack">
      <div class="section-head">
        <h2 class="section-title">REFERRAL REWARDS</h2>
        <button class="btn-outline btn-sm" id="home-promo-btn" type="button">PROMO CODE</button>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:0%"></div></div>
      <div class="actions-wrap">
        ${REFERRAL_TIERS.map((t) => `<span class="pill">${t.referrals} Refs &rarr; ${t.reward}</span>`).join("")}
      </div>
    </div>
  `;
}

function renderProfileScreen() {
  const p = state.profile || {};
  const showAdmin = isAdminPanelVisible(p);
  const mode = getStaffAccessMode(p);
  return `
    <div class="card card-elevated stack">
      <div class="row">
        <div>
          <h2 class="section-title" style="font-size:18px">${escapeHtml(p.fullName || "RoyalRush Player")}</h2>
          <div class="muted">${escapeHtml(p.email || "")}</div>
          <div class="muted">${escapeHtml(p.phone || "Not added")}</div>
        </div>
        <span class="pill">${escapeHtml(mode)}</span>
      </div>
      ${p.loadWarning ? `<div class="alert alert-info">${escapeHtml(p.loadWarning)}</div>` : ""}
      <div class="list-row">
        <span>Wallet Balance</span>
        <strong style="display:inline-flex;align-items:center;gap:6px;color:var(--gold-hi)">${COIN_SVG} ${Math.max(0, Number(p.coins ?? 0))} Coins</strong>
      </div>
      <div class="list-row">
        <span>My Referral Code</span>
        <strong>${escapeHtml(state.session?.referralCode || "RRPLAYER")}</strong>
      </div>
    </div>

    <div class="stack">
      <button class="drawer-item gold" id="profile-promo-btn" type="button">&#127873; Promo Code (Redeem Bonus Coins)</button>
      <button class="drawer-item" id="profile-install-btn" type="button">&#11015; ${deferredInstallPrompt ? "Install ROYALRUSH App" : "Web App &amp; Install Page"}</button>
      <button class="drawer-item" data-nav="/wallet" type="button">${COIN_SVG} My Wallet &amp; Transactions</button>
      <button class="drawer-item" data-nav="/leaderboard" type="button">&#127942; Leaderboard</button>
      <button class="drawer-item" data-nav="/notifications" type="button">&#128276; Notifications</button>
      ${showAdmin ? `<button class="drawer-item gold" data-nav="/admin" type="button">&#128737; ${mode === "HOST" ? "HOST FREE FIRE PANEL" : "ADMIN / HOST PANEL"}</button>` : ""}
      <button class="btn-danger" id="profile-signout-btn" type="button">SIGN OUT / SWITCH ACCOUNT</button>
    </div>
  `;
}

function renderWalletScreen() {
  const coins = Math.max(0, Number(state.profile?.coins ?? DEFAULT_COINS) || 0);
  const frozen = Boolean(state.profile?.withdrawFrozen);
  return `
    <div class="section-head">
      <h2 class="section-title">MY WALLET</h2>
      <span class="pill">${COIN_SVG} COINS ONLY</span>
    </div>
    <div class="card card-elevated stack" style="text-align:center;padding:22px 16px">
      <div class="muted">TOTAL AVAILABLE COINS</div>
      <div style="font-size:36px;font-weight:800;color:var(--gold-hi);display:inline-flex;align-items:center;justify-content:center;gap:10px">${COIN_SVG} ${coins}</div>
      <div class="sec">Default starting balance is 0 Coins. Redeem a Promo Code for bonus coins.</div>
    </div>
    ${frozen ? `<div class="alert alert-error">Withdrawals are currently frozen on your account by an administrator.</div>` : ""}
    <div class="grid-2">
      <button class="btn-gold" id="wallet-promo-btn" type="button">REDEEM PROMO</button>
      <button class="btn-outline" ${frozen ? "disabled" : ""} id="wallet-withdraw-btn" type="button">WITHDRAW COINS</button>
    </div>
    <div class="card sec">All coin adjustments, promo code rewards, and admin moderation actions sync directly with Supabase.</div>
  `;
}

function renderLeaderboardScreen() {
  return `
    <div class="section-head"><h2 class="section-title">LEADERBOARD</h2><span class="pill">TOP WINNERS</span></div>
    <div class="card stack">
      <div class="sec">Seasonal winner rankings appear here once tournaments settle. All rewards are shown strictly in Coins.</div>
      <div class="list-row"><strong>#1 &bull; Royal Slot</strong><span class="pill">${COIN_SVG} --</span></div>
      <div class="list-row"><strong>#2 &bull; Royal Slot</strong><span class="pill">${COIN_SVG} --</span></div>
      <div class="list-row"><strong>#3 &bull; Royal Slot</strong><span class="pill">${COIN_SVG} --</span></div>
    </div>
  `;
}

function renderNotificationsScreen() {
  return `
    <div class="section-head"><h2 class="section-title">NOTIFICATIONS</h2></div>
    <div class="card stack">
      <div class="list-row">
        <div>
          <strong>Welcome to ROYALRUSH</strong>
          <div class="muted">Default starting coins: 0. Redeem a promo code anytime from Profile or Menu.</div>
        </div>
        <span class="pill">NEW</span>
      </div>
    </div>
  `;
}

function render() {
  const isAuth = state.route === "/auth" || !state.session;
  let content = "";
  if (isAuth) {
    content = renderAuthScreen();
  } else if (state.route === "/") {
    content = renderHomeScreen();
  } else if (state.route === "/profile") {
    content = renderProfileScreen();
  } else if (state.route === "/wallet") {
    content = renderWalletScreen();
  } else if (state.route === "/leaderboard") {
    content = renderLeaderboardScreen();
  } else if (state.route === "/notifications") {
    content = renderNotificationsScreen();
  } else if (state.route.startsWith("/games/")) {
    content = renderGameScreen(state.route, state);
  } else if (state.route === "/admin") {
    content = renderAdminScreen(state);
  }

  appEl.innerHTML = isAuth
    ? content
    : `
      ${renderTopbar()}
      <main class="screen">${content}</main>
      ${renderBottomNav()}
      ${renderDrawer()}
      ${renderPromoModal()}
    `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => navigateTo(el.dataset.nav));
  });

  document.getElementById("open-drawer-btn")?.addEventListener("click", () => {
    state.drawerOpen = true;
    render();
  });
  document.getElementById("close-drawer-btn")?.addEventListener("click", () => {
    state.drawerOpen = false;
    render();
  });
  document.getElementById("drawer-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "drawer-backdrop") { state.drawerOpen = false; render(); }
  });

  const openPromo = () => {
    state.drawerOpen = false;
    state.promoModalOpen = true;
    state.promoMessage = null;
    render();
  };
  ["drawer-promo-btn", "profile-promo-btn", "home-promo-btn", "wallet-promo-btn"].forEach((id) => {
    document.getElementById(id)?.addEventListener("click", openPromo);
  });
  document.getElementById("close-promo-btn")?.addEventListener("click", () => {
    state.promoModalOpen = false;
    render();
  });
  document.getElementById("promo-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "promo-backdrop") { state.promoModalOpen = false; render(); }
  });
  document.getElementById("promo-redeem-btn")?.addEventListener("click", async () => {
    const code = document.getElementById("promo-input")?.value || "";
    const res = await redeemPromoCode(getSupabaseConfig(), state.session?.accessToken, state.session?.userId, code);
    state.promoMessage = { ok: res.ok, text: res.message };
    if (res.ok && state.profile) {
      state.profile.coins = res.balanceAfter != null
        ? res.balanceAfter
        : (Number(state.profile.coins || 0) + Number(res.rewardCoins || 0));
    }
    render();
  });

  const handleInstallOrDownload = async () => {
    state.drawerOpen = false;
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      render();
      return;
    }
    window.location.href = "/download.html";
  };
  ["drawer-install-btn", "profile-install-btn"].forEach((id) => {
    document.getElementById(id)?.addEventListener("click", handleInstallOrDownload);
  });

  document.getElementById("wallet-withdraw-btn")?.addEventListener("click", () => {
    if (state.profile?.withdrawFrozen) return;
    alert("Withdrawal requests require a linked Supabase wallet balance > 0 coins and admin approval.");
  });

  const doSignOut = async () => {
    const cfg = getSupabaseConfig();
    await signOutRemote(cfg, state.session?.accessToken);
    clearStoredSession();
    state.session = null;
    state.profile = null;
    state.drawerOpen = false;
    state.authError = null;
    state.authInfo = null;
    navigateTo("/auth", { replace: true });
  };
  document.getElementById("drawer-signout-btn")?.addEventListener("click", doSignOut);
  document.getElementById("profile-signout-btn")?.addEventListener("click", doSignOut);

  // Auth tab & forms
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.authTab = btn.dataset.authTab;
      state.authError = null;
      state.authInfo = null;
      render();
    });
  });

  const attachTypoHint = (inputId, hintId) => {
    const inp = document.getElementById(inputId);
    const hint = document.getElementById(hintId);
    if (!inp || !hint) return;
    inp.addEventListener("input", () => {
      const fix = detectEmailTypo(inp.value);
      if (fix) {
        hint.textContent = `Did you mean ${fix}?`;
        hint.hidden = false;
      } else {
        hint.hidden = true;
      }
    });
  };
  attachTypoHint("si-email", "si-typo");
  attachTypoHint("su-email", "su-typo");

  document.getElementById("signin-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("si-email")?.value || "";
    const password = document.getElementById("si-pass")?.value || "";
    state.authBusy = true;
    state.authError = null;
    render();
    const res = await signInWithEmail(email, password);
    state.authBusy = false;
    if (!res.ok) {
      state.authError = res.message;
      render();
      return;
    }
    state.session = res.session;
    state.profile = res.profile;
    navigateTo(resolveRoleHomeRoute(res.profile), { replace: true });
  });

  document.getElementById("signup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    state.authBusy = true;
    state.authError = null;
    state.authInfo = null;
    render();
    const res = await createAccount({
      fullName: document.getElementById("su-name")?.value || "",
      email: document.getElementById("su-email")?.value || "",
      phone: document.getElementById("su-phone")?.value || "",
      password: document.getElementById("su-pass")?.value || "",
      referralCode: document.getElementById("su-ref")?.value || ""
    });
    state.authBusy = false;
    if (!res.ok) {
      state.authError = res.message;
      render();
      return;
    }
    if (res.pendingVerification) {
      state.authInfo = res.message;
      state.authTab = "signin";
      render();
      return;
    }
    state.session = res.session;
    state.profile = res.profile;
    navigateTo(resolveRoleHomeRoute(res.profile), { replace: true });
  });

  // Home controls
  document.querySelectorAll("[data-banner-dot]").forEach((dot) => {
    dot.addEventListener("click", () => {
      state.bannerIndex = Number(dot.dataset.bannerDot || 0);
      render();
    });
  });
  document.querySelectorAll("[data-status-tab]").forEach((btn) => {
    btn.addEventListener("click", () => { state.statusTab = btn.dataset.statusTab; render(); });
  });

  // Free Fire controls
  document.querySelectorAll("[data-ff-mode]").forEach((btn) => {
    btn.addEventListener("click", () => { state.ffMode = btn.dataset.ffMode; render(); });
  });
  document.querySelectorAll("[data-ff-tab]").forEach((btn) => {
    btn.addEventListener("click", () => { state.ffTab = btn.dataset.ffTab; render(); });
  });

  // Interactive game canvases
  if (state.route === "/games/carrom") mountCarromCanvas(state);
  if (state.route === "/games/snakes") mountSnakesControls(state);
  if (state.route === "/admin") bindAdminEvents(state, render);
}

boot();
