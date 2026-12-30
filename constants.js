export const OWNER_ADMIN_EMAILS = new Set([
  "royalrush0099@gmail.com",
  "saganeshaurya@gmail.com"
]);

export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const DEFAULT_COINS = 0;

export const HOME_BANNERS = [
  {
    id: "banner_championship",
    title: "ROYAL RUSH",
    headline: "CHAMPIONSHIP",
    subtitle: "SEASON SHOWCASE • SKILL ARENA",
    badge: "FEATURED",
    art: "/assets/ludo.jpg",
    route: "/games/ludo"
  },
  {
    id: "banner_ludo",
    title: "LUDO ARENA",
    headline: "GRAND PRIX",
    subtitle: "CLASSIC BOARD FORMAT",
    badge: "BOARD",
    art: "/assets/ludo.jpg",
    route: "/games/ludo"
  },
  {
    id: "banner_snakes",
    title: "SNAKES & LADDERS",
    headline: "ROYAL CLIMB",
    subtitle: "FAST DICE DUELS",
    badge: "QUICK",
    art: "/assets/snakes.jpg",
    route: "/games/snakes"
  },
  {
    id: "banner_carrom",
    title: "CARROM CLUB",
    headline: "STRIKER MASTERS",
    subtitle: "20 / 10 / 50 • FOUL -50",
    badge: "TABLE",
    art: "/assets/carrom.jpg",
    route: "/games/carrom"
  },
  {
    id: "banner_freefire",
    title: "SQUAD ROYALE",
    headline: "BATTLE ARENA",
    subtitle: "CUSTOM ROOMS • IST SCHEDULE",
    badge: "SQUAD",
    art: "/assets/freefire.jpg",
    route: "/games/freefire"
  }
];

export const GAMES_CATALOG = [
  {
    id: "ludo",
    title: "LUDO",
    subtitle: "Play & Win",
    art: "/assets/ludo.jpg",
    route: "/games/ludo"
  },
  {
    id: "snakes",
    title: "SNAKES & LADDERS",
    subtitle: "Dice Duels",
    art: "/assets/snakes.jpg",
    route: "/games/snakes"
  },
  {
    id: "carrom",
    title: "CARROM",
    subtitle: "20 / 10 / -50",
    art: "/assets/carrom.jpg",
    route: "/games/carrom"
  },
  {
    id: "freefire",
    title: "FREE FIRE",
    subtitle: "Paid Matches",
    art: "/assets/freefire.jpg",
    route: "/games/freefire"
  }
];

export const FREE_FIRE_MODES = Array.from({ length: 10 }, (_, idx) => ({
  id: `mode_${idx + 1}`,
  index: idx + 1,
  label: idx === 0
    ? "BR Solo"
    : idx === 1
      ? "BR Duo"
      : idx === 2
        ? "BR Squad"
        : idx === 3
          ? "Clash Squad 4v4"
          : `Mode ${idx + 1}`
}));

export const REFERRAL_TIERS = [
  { referrals: 3, reward: "10 COINS" },
  { referrals: 5, reward: "30 COINS" },
  { referrals: 15, reward: "100 COINS" }
];

export const CARROM_SCORING = {
  white: 20,
  black: 10,
  queen: 50,
  foulPenalty: -50
};

export const COIN_SVG = `<svg class="coin-icon" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="rrCoinG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFE699"/><stop offset="50%" stop-color="#D4AF37"/><stop offset="100%" stop-color="#9E7B23"/></linearGradient></defs><circle cx="12" cy="12" r="10" fill="url(#rrCoinG)" stroke="#5E4713" stroke-width="1.2"/><circle cx="12" cy="12" r="7" fill="none" stroke="#FFF2B8" stroke-opacity="0.7" stroke-width="1"/><path d="M12 7.2l1.35 2.75 3.05.45-2.2 2.15.52 3.02L12 14.15l-2.72 1.42.52-3.02-2.2-2.15 3.05-.45z" fill="#3D2B08"/></svg>`;

export function stripRupee(value) {
  return String(value ?? "").replace(/\u20B9/g, "").trim();
}

export function escapeHtml(value) {
  return stripRupee(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function isOwnerEmail(email) {
  return OWNER_ADMIN_EMAILS.has(normalizeEmail(email));
}

export function detectEmailTypo(email) {
  const clean = normalizeEmail(email);
  const parts = clean.split("@");
  if (parts.length !== 2) return null;
  const [local, domain] = parts;
  const fixes = {
    "gnail.com": "gmail.com",
    "gmial.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gmai.com": "gmail.com",
    "gmail.co": "gmail.com",
    "hotmial.com": "hotmail.com",
    "outlok.com": "outlook.com",
    "yaho.com": "yahoo.com"
  };
  return fixes[domain] ? `${local}@${fixes[domain]}` : null;
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

export function normalizePhoneIN(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 13) return `+${digits}`;
  return "";
}

export function normalizePromoCode(raw) {
  return stripRupee(raw).toUpperCase().replace(/\s+/g, "");
}

export function generateReferralCode(userId) {
  const clean = String(userId ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `RR${clean.slice(0, 6) || "PLAYER"}`;
}

export function formatIstDateTime(epochMs) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).format(new Date(epochMs)) + " IST";
  } catch {
    return new Date(epochMs).toLocaleString();
  }
}

export function getStaffAccessMode(profile) {
  if (!profile || profile.blockedReason) return "PLAYER";
  const role = String(profile.role || "PLAYER").trim().toUpperCase();
  const email = normalizeEmail(profile.email);
  const owner = isOwnerEmail(email);
  if (owner && (role === "OWNER" || role === "ADMIN" || profile.isAdmin)) {
    return "OWNER";
  }
  if (role === "ADMIN" && profile.isAdmin === true) {
    return "ADMIN";
  }
  if (role === "HOST") {
    return "HOST";
  }
  return "PLAYER";
}

export function isFullAdminOrOwner(profile) {
  const mode = getStaffAccessMode(profile);
  return mode === "OWNER" || mode === "ADMIN";
}

export function isAdminPanelVisible(profile) {
  return getStaffAccessMode(profile) !== "PLAYER";
}

export function getAccessBlockReason(profile, nowMs = Date.now()) {
  if (!profile) return null;
  if (profile.forceSignOut) {
    return "You were signed out by an administrator. Please sign in again.";
  }
  if (profile.isBanned) {
    return profile.bannedReason
      ? `Your account is banned: ${stripRupee(profile.bannedReason)}`
      : "Your account has been banned by an administrator.";
  }
  if (profile.suspendedUntilMs && profile.suspendedUntilMs > nowMs) {
    return `Your account is temporarily suspended until ${formatIstDateTime(profile.suspendedUntilMs)}.`;
  }
  return null;
}

export function resolveRoleHomeRoute(profile) {
  const mode = getStaffAccessMode(profile);
  if (mode === "HOST") return "/admin";
  if (mode === "OWNER" || mode === "ADMIN") return "/admin";
  return "/";
}
