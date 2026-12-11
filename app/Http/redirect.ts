import { route } from "./Router";
import type { AppContext } from "./context";

export type RedirectStatus = 302 | 303 | 307 | 308;

/** Relative path that is safe to redirect to (rejects URLs with another host). */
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

/** Redirect to a named route: `redirectRoute(c, "users.index")`. */
export function redirectRoute(
  c: AppContext,
  name: string,
  params: Record<string, string | number> = {},
  status: RedirectStatus = 302,
) {
  return c.redirect(route(name, params), status);
}

/**
 * Go back to the previous page, only when it is still on the same host.
 * Used after a form submit (PRG pattern).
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

/** Flash data to the session then redirect (a form success status, for example). */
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

/** Flash validation errors to the session then go back to the previous page. */
export function redirectBackWithErrors(
  c: AppContext,
  fields: Record<string, string[]>,
  fallback = "/",
) {
  return redirectWith(c, safeRedirectPath(c.req.header("referer"), fallback), { errors: fields });
}
