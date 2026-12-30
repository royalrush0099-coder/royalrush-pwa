const VALID_ROUTES = new Set([
  "/",
  "/auth",
  "/profile",
  "/wallet",
  "/leaderboard",
  "/notifications",
  "/games/ludo",
  "/games/carrom",
  "/games/snakes",
  "/games/freefire",
  "/admin"
]);

export function getCurrentRoute() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return VALID_ROUTES.has(path) ? path : "/";
}

export function navigateTo(route, { replace = false } = {}) {
  const target = VALID_ROUTES.has(route) ? route : "/";
  if (window.location.pathname !== target) {
    if (replace) window.history.replaceState({}, "", target);
    else window.history.pushState({}, "", target);
  }
  window.dispatchEvent(new CustomEvent("rr:route", { detail: target }));
}
