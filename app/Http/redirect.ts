import { route } from "./Router";
import type { AppContext } from "./context";

export type RedirectStatus = 302 | 303 | 307 | 308;

/** Path relatif yang aman untuk redirect (menolak URL dengan host lain). */
export function safeRedirectPath(
  target: string | null | undefined,
  fallback = "/",
): string {
  if (!target) return fallback;

  try {
    const url = new URL(target, "http://local");
    return `${url.pathname}${url.search}${url.hash}` || fallback;
  } catch {
    return fallback;
  }
}

export function redirectTo(c: AppContext, path: string, status: RedirectStatus = 302) {
  return c.redirect(path, status);
}

/** Redirect ke named route: `redirectRoute(c, "users.index")`. */
export function redirectRoute(
  c: AppContext,
  name: string,
  params: Record<string, string | number> = {},
  status: RedirectStatus = 302,
) {
  return c.redirect(route(name, params), status);
}

/**
 * Kembali ke halaman asal, hanya bila masih di host yang sama.
 * Dipakai setelah submit form (PRG pattern).
 */
export function redirectBack(c: AppContext, fallback = "/", status: RedirectStatus = 303) {
  const referer = c.req.header("referer");
  if (!referer) return c.redirect(fallback, status);

  try {
    const target = new URL(referer);
    const currentHost = c.req.header("host");

    if (currentHost && target.host !== currentHost) return c.redirect(fallback, status);
    return c.redirect(safeRedirectPath(referer, fallback), status);
  } catch {
    return c.redirect(fallback, status);
  }
}

/** Flash data ke session lalu redirect (misalnya status sukses form). */
export function redirectWith(
  c: AppContext,
  path: string,
  data: Record<string, unknown>,
  status: RedirectStatus = 303,
) {
  const session = c.get("session");
  if (session) {
    for (const [key, value] of Object.entries(data)) session.flash(key, value);
  }

  return c.redirect(path, status);
}

/** Flash error validasi ke session lalu kembali ke halaman asal. */
export function redirectBackWithErrors(
  c: AppContext,
  fields: Record<string, string[]>,
  fallback = "/",
) {
  return redirectWith(c, safeRedirectPath(c.req.header("referer"), fallback), { errors: fields });
}
