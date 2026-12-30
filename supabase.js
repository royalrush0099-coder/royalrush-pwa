import {
  DEFAULT_COINS,
  SESSION_MAX_AGE_MS,
  detectEmailTypo,
  generateReferralCode,
  getAccessBlockReason,
  isOwnerEmail,
  isValidEmail,
  normalizeEmail,
  normalizePhoneIN,
  normalizePromoCode,
  stripRupee
} from "./constants.js";

const SESSION_KEY = "royalrush_auth_session_v1";
const PROMO_CACHE_KEY = "royalrush_promo_codes_v1";
const PROMO_REDEEM_KEY = "royalrush_promo_redemptions_v1";

export function getSupabaseConfig() {
  const raw = window.__ROYALRUSH_CONFIG__ || {};
  const url = String(raw.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(raw.SUPABASE_PUBLISHABLE_KEY || "").trim();

  if (!url || !url.startsWith("https://")) {
    return { valid: false, reason: "SUPABASE_URL must be a valid https:// project URL." };
  }
  if (!key) {
    return {
      valid: false,
      reason: "SUPABASE_PUBLISHABLE_KEY is not set yet. Set it in .env and run npm run build."
    };
  }
  if (key.includes("...") || key.includes("…")) {
    return {
      valid: false,
      reason: "SUPABASE_PUBLISHABLE_KEY appears truncated or masked."
    };
  }
  if (key.startsWith("sb_secret_") || /service_role/i.test(key)) {
    return {
      valid: false,
      reason: "Refusing to use a secret/service_role key in client-side code."
    };
  }
  return { valid: true, url, key };
}

export function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.accessToken || !parsed?.userId) return null;
    const now = Date.now();
    if (now - (parsed.lastActiveAtMs || parsed.createdAtMs || 0) > SESSION_MAX_AGE_MS) {
      clearStoredSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session) {
  try {
    const payload = { ...session, lastActiveAtMs: Date.now() };
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return session;
  }
}

export function clearStoredSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return { raw: "", json: null };
  try {
    return { raw: text, json: JSON.parse(text) };
  } catch {
    return { raw: text, json: null };
  }
}

function extractPgError(status, body) {
  const json = body?.json;
  return {
    status,
    code: String(json?.code || json?.error_code || json?.error || ""),
    message: String(json?.message || json?.msg || json?.error_description || body?.raw || "").slice(0, 260),
    hint: String(json?.hint || "")
  };
}

function isSchemaMismatch(err) {
  return (
    err.code === "PGRST202" ||
    err.code === "PGRST204" ||
    err.code === "PGRST205" ||
    err.code === "42703" ||
    ((err.status === 404 || err.status === 400) && /schema cache/i.test(err.message))
  );
}

function extractMissingColumn(err) {
  const m = err.message || "";
  const pgrst = m.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrst) return pgrst[1];
  const pg1 = m.match(/column "([a-zA-Z0-9_]+)"(?: of relation "[^"]+")? does not exist/i);
  if (pg1) return pg1[1];
  const pg2 = m.match(/column [a-zA-Z0-9_]+\.([a-zA-Z0-9_]+) does not exist/i);
  if (pg2) return pg2[1];
  return null;
}

function logDiag(stage, err, isWarning = false) {
  const line = `[${stage}] status=${err.status ?? "N/A"} code=${err.code || "none"} msg=${err.message || ""} hint=${err.hint || "none"}`;
  if (isWarning) console.warn("RoyalRushAuth:", line);
  else console.error("RoyalRushAuth:", line);
}

export async function refreshSessionIfNeeded(session) {
  const cfg = getSupabaseConfig();
  if (!cfg.valid || !session?.refreshToken) return session;
  const expiresAtMs = session.expiresAtMs || 0;
  if (expiresAtMs > Date.now() + 60_000) return session;

  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refreshToken })
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      logDiag("REFRESH_SESSION", extractPgError(res.status, body), res.status === 400 || res.status === 401);
      if (res.status === 400 || res.status === 401) {
        clearStoredSession();
        return null;
      }
      return session;
    }
    const updated = {
      ...session,
      accessToken: body.json.access_token,
      refreshToken: body.json.refresh_token || session.refreshToken,
      expiresAtMs: Date.now() + (Number(body.json.expires_in || 3600) * 1000)
    };
    return saveStoredSession(updated);
  } catch (e) {
    console.warn("RoyalRushAuth: refresh skipped (offline)", e?.message);
    return session;
  }
}

export async function signInWithEmail(rawEmail, rawPassword) {
  const cfg = getSupabaseConfig();
  if (!cfg.valid) return { ok: false, message: cfg.reason };

  const email = normalizeEmail(rawEmail);
  const typo = detectEmailTypo(email);
  if (!isValidEmail(email)) {
    return {
      ok: false,
      message: typo
        ? `Please fix your email address. Did you mean ${typo}?`
        : "Please enter a valid email address."
    };
  }
  if (!rawPassword || rawPassword.length < 6) {
    return { ok: false, message: "Password must be at least 6 characters." };
  }

  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: rawPassword })
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      const err = extractPgError(res.status, body);
      const isExpected = /invalid_credentials|invalid login credentials|invalid_grant|email_not_confirmed|not confirmed/i.test(`${err.code} ${err.message}`);
      logDiag("SIGN_IN", err, isExpected);
      if (/email_not_confirmed|not confirmed/i.test(`${err.code} ${err.message}`)) {
        return { ok: false, message: "Please confirm your email address, then sign in." };
      }
      if (typo && /invalid|credentials/i.test(`${err.code} ${err.message}`)) {
        return { ok: false, message: `Account not found. Did you mean ${typo}?` };
      }
      if (/invalid|credentials/i.test(`${err.code} ${err.message}`)) {
        return {
          ok: false,
          message: "Incorrect email or password. If you don't have an account yet, switch to Create Account."
        };
      }
      return { ok: false, message: err.message || `Sign in failed (HTTP ${res.status}).` };
    }

    const user = body.json.user;
    const accessToken = body.json.access_token;
    const refreshToken = body.json.refresh_token || "";
    const expiresAtMs = Date.now() + (Number(body.json.expires_in || 3600) * 1000);
    const meta = user?.user_metadata || {};
    const fallbackName = String(meta.full_name || email.split("@")[0] || "RoyalRush Player");
    const fallbackPhone = String(meta.phone || user?.phone || "");

    await registerProfileRemote(cfg, accessToken, {
      userId: user.id,
      fullName: fallbackName,
      email: user.email || email,
      phone: fallbackPhone,
      myReferralCode: generateReferralCode(user.id),
      referredByCode: null
    });

    const profile = await fetchMyProfile(cfg, accessToken, user);
    const blockReason = getAccessBlockReason(profile);
    if (blockReason) {
      await signOutRemote(cfg, accessToken);
      clearStoredSession();
      return { ok: false, message: blockReason };
    }

    const session = saveStoredSession({
      userId: user.id,
      email: profile.email,
      fullName: profile.fullName,
      phone: profile.phone,
      referralCode: generateReferralCode(user.id),
      role: profile.role,
      isAdmin: profile.isAdmin,
      accessToken,
      refreshToken,
      expiresAtMs,
      createdAtMs: Date.now()
    });
    return { ok: true, session, profile };
  } catch (e) {
    return { ok: false, message: `Network error while signing in: ${e?.message || "Check connection."}` };
  }
}

export async function createAccount({ fullName, email: rawEmail, phone: rawPhone, password, referralCode }) {
  const cfg = getSupabaseConfig();
  if (!cfg.valid) return { ok: false, message: cfg.reason };

  const cleanName = stripRupee(fullName).trim();
  const email = normalizeEmail(rawEmail);
  const typo = detectEmailTypo(email);
  const phone = normalizePhoneIN(rawPhone);
  const cleanRef = stripRupee(referralCode).trim().toUpperCase() || null;

  if (cleanName.length < 2) {
    return { ok: false, message: "Please enter your full name (at least 2 characters)." };
  }
  if (!isValidEmail(email)) {
    return {
      ok: false,
      message: typo
        ? `Please fix your email typo. Did you mean ${typo}?`
        : "Please enter a valid email address."
    };
  }
  if (typo) {
    return { ok: false, message: `Did you mean ${typo}? Please verify your email before continuing.` };
  }
  if (!phone) {
    return { ok: false, message: "Please enter a valid 10-digit Indian mobile number (+91)." };
  }
  if (!password || password.length < 6) {
    return { ok: false, message: "Password must be at least 6 characters." };
  }

  try {
    // Compatible with Supabase "Confirm email" OFF — no localhost:3000 email redirect passed.
    const res = await fetch(`${cfg.url}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        data: {
          full_name: cleanName,
          phone,
          ...(cleanRef ? { referred_by_code: cleanRef } : {})
        }
      })
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      const err = extractPgError(res.status, body);
      const isExpected = /already|exists|user_already_exists|weak_password|email_address_invalid/i.test(`${err.code} ${err.message}`);
      logDiag("SIGN_UP", err, isExpected);
      if (/already|exists|user_already_exists/i.test(`${err.code} ${err.message}`)) {
        return { ok: false, message: "An account with this email already exists. Please switch to Sign In." };
      }
      if (/weak_password/i.test(`${err.code} ${err.message}`)) {
        return { ok: false, message: "Password is too weak. Use at least 6 characters." };
      }
      if (/email_address_invalid/i.test(`${err.code} ${err.message}`)) {
        return { ok: false, message: "Please enter a valid email address (e.g. name@gmail.com)." };
      }
      return { ok: false, message: err.message || `Unable to create account (HTTP ${res.status}).` };
    }

    const user = body.json?.user || body.json;
    const accessToken = body.json?.access_token;
    const refreshToken = body.json?.refresh_token || "";

    if (!accessToken || !user?.id) {
      return {
        ok: true,
        pendingVerification: true,
        message: "Account created! Check your email to confirm, then sign in."
      };
    }

    const myReferralCode = generateReferralCode(user.id);
    const syncRes = await registerProfileRemote(cfg, accessToken, {
      userId: user.id,
      fullName: cleanName,
      email,
      phone,
      myReferralCode,
      referredByCode: cleanRef
    });

    if (!syncRes.ok && !syncRes.schemaFallback) {
      return {
        ok: false,
        message: `Account created, but saving profile failed (${syncRes.code || `HTTP ${syncRes.status}`}): ${syncRes.message}. ${syncRes.hint || ""}`.trim()
      };
    }

    const profile = syncRes.schemaFallback
      ? {
          id: user.id,
          username: email.split("@")[0],
          fullName: cleanName,
          email,
          phone,
          role: isOwnerEmail(email) ? "ADMIN" : "PLAYER",
          isAdmin: isOwnerEmail(email),
          coins: DEFAULT_COINS,
          isBanned: false,
          bannedReason: null,
          suspendedUntilMs: null,
          forceSignOut: false,
          withdrawFrozen: false
        }
      : await fetchMyProfile(cfg, accessToken, user);

    const blockReason = getAccessBlockReason(profile);
    if (blockReason) {
      await signOutRemote(cfg, accessToken);
      clearStoredSession();
      return { ok: false, message: blockReason };
    }

    const session = saveStoredSession({
      userId: user.id,
      email,
      fullName: profile.fullName,
      phone,
      referralCode: myReferralCode,
      role: profile.role,
      isAdmin: profile.isAdmin,
      accessToken,
      refreshToken,
      expiresAtMs: Date.now() + (Number(body.json.expires_in || 3600) * 1000),
      createdAtMs: Date.now()
    });
    return { ok: true, session, profile };
  } catch (e) {
    return { ok: false, message: `Network error while creating account: ${e?.message || "Check connection."}` };
  }
}

export async function signOutRemote(cfg, token) {
  if (!cfg?.valid || !token) return;
  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: "POST",
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}` }
    });
  } catch {
    // ignore network failure on sign out
  }
}

async function registerProfileRemote(cfg, token, info) {
  const username = (info.email || "player").split("@")[0] || "player";

  // 1) Primary SECURITY DEFINER RPC
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/register_player_profile`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_full_name: info.fullName,
        p_phone: info.phone,
        p_referred_by_code: info.referredByCode || null,
        p_disclaimer_accepted_at: new Date().toISOString()
      })
    });
    if (res.ok) return { ok: true };
    const err = extractPgError(res.status, await parseJsonSafe(res));
    logDiag("REGISTER_RPC", err, isSchemaMismatch(err));
  } catch (e) {
    console.warn("RoyalRushAuth: REGISTER_RPC IO", e?.message);
  }

  // 2) Adaptive PATCH stripping any unmigrated columns
  const patchBody = {
    username,
    full_name: info.fullName,
    phone: info.phone,
    email: info.email,
    referral_code: info.myReferralCode,
    ...(info.referredByCode ? { referred_by_code: info.referredByCode } : {}),
    last_active_at: new Date().toISOString()
  };

  for (let i = 0; i < 8; i++) {
    if (!Object.keys(patchBody).length) break;
    const res = await fetch(`${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(info.userId)}`, {
      method: "PATCH",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
        Prefer: "return=representation",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(patchBody)
    });
    const body = await parseJsonSafe(res);
    if (res.ok && body.raw.trim() !== "[]") return { ok: true };
    const err = extractPgError(res.status, body);
    if (err.code === "PGRST205") {
      logDiag("PROFILE_PATCH", err, true);
      return { ok: false, schemaFallback: true, ...err };
    }
    if (err.code === "42501" || (res.status === 403 && /permission denied/i.test(err.message))) {
      const hint = err.hint || "Run: GRANT USAGE ON SCHEMA public TO authenticated; GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;";
      logDiag("PROFILE_PATCH", { ...err, hint }, true);
      return { ok: false, ...err, hint };
    }
    const missingCol = extractMissingColumn(err);
    if (missingCol && missingCol in patchBody) {
      delete patchBody[missingCol];
      continue;
    }
    if (res.status !== 200 && res.status !== 201) {
      logDiag("PROFILE_PATCH", err, isSchemaMismatch(err));
    }
    break;
  }

  // 3) Adaptive INSERT with ignore-duplicates (coins=0, role=PLAYER)
  const insertBody = {
    id: info.userId,
    username,
    full_name: info.fullName,
    email: info.email,
    phone: info.phone,
    referral_code: info.myReferralCode,
    ...(info.referredByCode ? { referred_by_code: info.referredByCode } : {}),
    coins: DEFAULT_COINS,
    role: "PLAYER",
    is_admin: false,
    account_status: "ACTIVE"
  };

  for (let i = 0; i < 12; i++) {
    const res = await fetch(`${cfg.url}/rest/v1/profiles`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
        Prefer: "resolution=ignore-duplicates,return=representation",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(insertBody)
    });
    if (res.ok || res.status === 409) return { ok: true };
    const err = extractPgError(res.status, await parseJsonSafe(res));
    const missingCol = extractMissingColumn(err);
    if (missingCol && missingCol !== "id" && missingCol in insertBody) {
      delete insertBody[missingCol];
      continue;
    }
    const schemaMissing = isSchemaMismatch(err);
    logDiag("PROFILE_INSERT", err, schemaMissing);
    return { ok: false, schemaFallback: schemaMissing, ...err };
  }
  return { ok: false, schemaFallback: true, status: 400, code: "PGRST204", message: "No matching columns on profiles." };
}

export async function fetchMyProfile(cfg, token, user) {
  const userId = user.id || user.userId;
  const fallbackEmail = normalizeEmail(user.email || "");
  const fallback = {
    id: userId,
    username: fallbackEmail.split("@")[0] || "player",
    fullName: user.user_metadata?.full_name || user.fullName || fallbackEmail.split("@")[0] || "RoyalRush Player",
    email: fallbackEmail,
    phone: user.user_metadata?.phone || user.phone || "Not added",
    role: isOwnerEmail(fallbackEmail) ? "ADMIN" : "PLAYER",
    isAdmin: isOwnerEmail(fallbackEmail),
    coins: DEFAULT_COINS,
    isBanned: false,
    bannedReason: null,
    suspendedUntilMs: null,
    forceSignOut: false,
    withdrawFrozen: false
  };

  const fullSelect = "id,username,full_name,phone,email,level,is_admin,role,coins,is_banned,banned_reason,suspended_until,force_sign_out,withdraw_frozen";
  async function execGet(select) {
    const res = await fetch(`${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=${select}&limit=1`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    return { res, body: await parseJsonSafe(res) };
  }

  try {
    let { res, body } = await execGet(fullSelect);
    if (res.status === 400 && /column|PGRST204|42703/i.test(body.raw)) {
      ({ res, body } = await execGet("*"));
    }
    if (!res.ok) {
      const err = extractPgError(res.status, body);
      const isExpected = res.status === 404 || err.code === "42501" || /schema cache|permission denied/i.test(err.message);
      logDiag("FETCH_PROFILE", err, isExpected);
      return { ...fallback, loadWarning: err.code === "42501" ? "Grant SELECT on public.profiles to authenticated in Supabase SQL Editor." : null };
    }
    const row = Array.isArray(body.json) ? body.json[0] : null;
    if (!row) return fallback;
    const email = normalizeEmail(row.email || fallbackEmail);
    const owner = isOwnerEmail(email);
    const rawRole = String(row.role || "PLAYER").toUpperCase();
    const role = owner && rawRole !== "OWNER" ? "ADMIN" : rawRole;
    const profile = {
      id: row.id || userId,
      username: row.username || fallback.username,
      fullName: row.full_name || fallback.fullName,
      email,
      phone: row.phone || fallback.phone,
      role,
      isAdmin: Boolean(row.is_admin || owner),
      coins: Math.max(0, Number(row.coins ?? DEFAULT_COINS) || DEFAULT_COINS),
      isBanned: Boolean(row.is_banned),
      bannedReason: row.banned_reason || null,
      suspendedUntilMs: row.suspended_until ? Date.parse(row.suspended_until) || null : null,
      forceSignOut: Boolean(row.force_sign_out),
      withdrawFrozen: Boolean(row.withdraw_frozen)
    };
    profile.blockedReason = getAccessBlockReason(profile);
    return profile;
  } catch (e) {
    console.warn("RoyalRushAuth: FETCH_PROFILE IO", e?.message);
    return fallback;
  }
}

export async function adminFetchProfiles(cfg, token) {
  // Primary RPC: admin_list_profiles()
  try {
    const rpc = await fetch(`${cfg.url}/rest/v1/rpc/admin_list_profiles`, {
      method: "POST",
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}"
    });
    const body = await parseJsonSafe(rpc);
    if (rpc.ok && Array.isArray(body.json)) {
      return { ok: true, rows: body.json.map(normalizeAdminRow) };
    }
  } catch {
    // fall through to direct GET
  }

  const res = await fetch(`${cfg.url}/rest/v1/profiles?select=*&order=created_at.desc&limit=200`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  const body = await parseJsonSafe(res);
  if (!res.ok) {
    const err = extractPgError(res.status, body);
    return { ok: false, message: `${err.code || `HTTP ${res.status}`}: ${err.message || "Unable to fetch profiles."}` };
  }
  return { ok: true, rows: (Array.isArray(body.json) ? body.json : []).map(normalizeAdminRow) };
}

function normalizeAdminRow(r) {
  const email = normalizeEmail(r.email || "");
  return {
    id: r.id || r.user_id,
    displayName: stripRupee(r.full_name || r.username || email.split("@")[0] || "Player"),
    email,
    phone: r.phone || "Not added",
    role: String(r.role || "PLAYER").toUpperCase(),
    isAdmin: Boolean(r.is_admin),
    coins: Math.max(0, Number(r.coins ?? r.total_coins ?? DEFAULT_COINS) || 0),
    isBanned: Boolean(r.is_banned),
    bannedReason: r.banned_reason || "",
    suspendedUntilMs: r.suspended_until ? Date.parse(r.suspended_until) || null : null,
    forceSignOut: Boolean(r.force_sign_out),
    withdrawFrozen: Boolean(r.withdraw_frozen),
    isProtectedOwner: isOwnerEmail(email)
  };
}

export async function callAdminRpc(cfg, token, fnName, payload) {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const body = await parseJsonSafe(res);
  if (!res.ok) {
    const err = extractPgError(res.status, body);
    return { ok: false, message: `${err.code || `HTTP ${res.status}`}: ${err.message}` };
  }
  return { ok: true, data: body.json };
}

// Promo codes backed by Supabase RPC/table with safe local fallback
export async function fetchPromoCodes(cfg, token) {
  if (cfg.valid && token) {
    try {
      const res = await fetch(`${cfg.url}/rest/v1/promo_codes?select=*&order=created_at.desc`, {
        headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, Accept: "application/json" }
      });
      const body = await parseJsonSafe(res);
      if (res.ok && Array.isArray(body.json)) {
        const mapped = body.json.map((p) => ({
          id: p.id,
          code: normalizePromoCode(p.code),
          rewardCoins: Number(p.reward_coins || 0),
          maxUses: p.max_uses ?? null,
          perUserLimit: Number(p.per_user_limit || 1),
          currentUses: Number(p.current_uses || 0),
          isActive: p.is_active !== false,
          expiresAt: p.expires_at || null
        }));
        localStorage.setItem(PROMO_CACHE_KEY, JSON.stringify(mapped));
        return { ok: true, items: mapped };
      }
    } catch {
      // fall back to local cache
    }
  }
  try {
    return { ok: true, items: JSON.parse(localStorage.getItem(PROMO_CACHE_KEY) || "[]"), localOnly: true };
  } catch {
    return { ok: true, items: [], localOnly: true };
  }
}

export async function savePromoCode(cfg, token, item) {
  const cleanCode = normalizePromoCode(item.code);
  const reward = parseInt(item.rewardCoins, 10);
  if (cleanCode.length < 2) return { ok: false, message: "Code must be at least 2 characters." };
  if (!Number.isFinite(reward) || reward <= 0) return { ok: false, message: "Reward coins must be > 0." };

  const payload = {
    code: cleanCode,
    reward_coins: reward,
    max_uses: item.maxUses ? parseInt(item.maxUses, 10) : null,
    per_user_limit: Math.max(1, parseInt(item.perUserLimit || 1, 10)),
    is_active: item.isActive !== false,
    expires_at: item.expiresAt || null
  };

  if (cfg.valid && token) {
    try {
      const url = item.id && !String(item.id).startsWith("local_")
        ? `${cfg.url}/rest/v1/promo_codes?id=eq.${encodeURIComponent(item.id)}`
        : `${cfg.url}/rest/v1/promo_codes`;
      const method = item.id && !String(item.id).startsWith("local_") ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${token}`,
          Prefer: "return=representation",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) return { ok: true, message: `Promo code ${cleanCode} saved.` };
      const err = extractPgError(res.status, await parseJsonSafe(res));
      if (!isSchemaMismatch(err)) return { ok: false, message: err.message || "Could not save promo code." };
    } catch {
      // fall through
    }
  }

  const list = JSON.parse(localStorage.getItem(PROMO_CACHE_KEY) || "[]");
  const idx = list.findIndex((p) => p.id === item.id || p.code === cleanCode);
  const record = {
    id: item.id || `local_${Date.now()}`,
    code: cleanCode,
    rewardCoins: reward,
    maxUses: payload.max_uses,
    perUserLimit: payload.per_user_limit,
    currentUses: idx >= 0 ? list[idx].currentUses : 0,
    isActive: payload.is_active,
    expiresAt: payload.expires_at
  };
  if (idx >= 0) list[idx] = record; else list.unshift(record);
  localStorage.setItem(PROMO_CACHE_KEY, JSON.stringify(list));
  return { ok: true, message: `Promo code ${cleanCode} saved (run SQL migration for cloud sync).` };
}

export async function deletePromoCode(cfg, token, id) {
  if (cfg.valid && token && !String(id).startsWith("local_")) {
    const res = await fetch(`${cfg.url}/rest/v1/promo_codes?id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}` }
    });
    if (res.ok) return { ok: true };
  }
  const list = JSON.parse(localStorage.getItem(PROMO_CACHE_KEY) || "[]").filter((p) => p.id !== id);
  localStorage.setItem(PROMO_CACHE_KEY, JSON.stringify(list));
  return { ok: true };
}

export async function redeemPromoCode(cfg, token, userId, rawCode) {
  const code = normalizePromoCode(rawCode);
  if (code.length < 2) return { ok: false, message: "Enter a valid promo code." };

  if (cfg.valid && token) {
    try {
      const res = await fetch(`${cfg.url}/rest/v1/rpc/redeem_promo_code`, {
        method: "POST",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ p_code: code })
      });
      const body = await parseJsonSafe(res);
      if (res.ok && body.json) {
        if (body.json.success === false) {
          return { ok: false, message: stripRupee(body.json.message || "Promo code could not be redeemed.") };
        }
        return {
          ok: true,
          rewardCoins: Number(body.json.reward_coins || 0),
          balanceAfter: Number(body.json.balance_after ?? body.json.total_coins ?? 0),
          message: stripRupee(body.json.message || `Redeemed ${code}!`)
        };
      }
      const err = extractPgError(res.status, body);
      if (!isSchemaMismatch(err)) return { ok: false, message: err.message || "Promo redemption failed." };
    } catch {
      // fall through to local check
    }
  }

  const list = JSON.parse(localStorage.getItem(PROMO_CACHE_KEY) || "[]");
  const item = list.find((p) => p.code === code);
  if (!item || !item.isActive) return { ok: false, message: "Promo code is invalid or inactive." };
  if (item.expiresAt && Date.parse(item.expiresAt) <= Date.now()) return { ok: false, message: "Promo code has expired." };
  if (item.maxUses && item.currentUses >= item.maxUses) return { ok: false, message: "Promo code usage limit reached." };

  const redemptions = JSON.parse(localStorage.getItem(PROMO_REDEEM_KEY) || "[]");
  const usedByUser = redemptions.filter((r) => r.userId === userId && r.code === code).length;
  if (usedByUser >= (item.perUserLimit || 1)) return { ok: false, message: "You already redeemed this promo code." };

  item.currentUses = (item.currentUses || 0) + 1;
  redemptions.push({ userId, code, rewardCoins: item.rewardCoins, at: Date.now() });
  localStorage.setItem(PROMO_CACHE_KEY, JSON.stringify(list));
  localStorage.setItem(PROMO_REDEEM_KEY, JSON.stringify(redemptions));
  return {
    ok: true,
    rewardCoins: item.rewardCoins,
    balanceAfter: null,
    message: `Redeemed ${code} for +${item.rewardCoins} Coins!`
  };
}
