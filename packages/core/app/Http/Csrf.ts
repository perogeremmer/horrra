import { createMiddleware } from "hono/factory";
import { randomToken, timingSafeEqual } from "@horrra/core/Support/encoding";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { AppContext, AppEnv } from "./context";

/** Session name the token is stored under, and the header/field that carry it. */
export const CSRF_SESSION_KEY = "_csrf";
export const CSRF_HEADER = "x-csrf-token";
export const CSRF_FIELD = "_token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function sessionOf(c: AppContext) {
  const session = c.get("session");
  if (!session) {
    throw new Error(
      "CSRF requires the session middleware. Register session() before csrfProtection().",
    );
  }
  return session;
}

/**
 * CSRF token for this request. It is created once and stored in the session,
 * so it stays stable for the lifetime of the session (for several forms, for
 * example).
 */
export function csrfToken(c: AppContext): string {
  const session = sessionOf(c);
  const existing = session.get<string>(CSRF_SESSION_KEY);
  if (existing) return existing;

  const token = randomToken(32);
  session.set(CSRF_SESSION_KEY, token);
  return token;
}

async function tokenFromRequest(c: AppContext): Promise<string | undefined> {
  const header = c.req.header(CSRF_HEADER);
  if (header) return header;

  const contentType = c.req.header("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const value = body?.[CSRF_FIELD];
    return typeof value === "string" ? value : undefined;
  }

  if (contentType.includes("form")) {
    // Hono caches the parsed result, so the handler can still read the body.
    const body = await c.req.parseBody().catch(() => undefined);
    const value = body?.[CSRF_FIELD];
    return typeof value === "string" ? value : undefined;
  }

  return undefined;
}

/**
 * Compare the token from the `x-csrf-token` header or the `_token` field with
 * the token in the session. The comparison is constant time.
 */
export async function verifyCsrf(c: AppContext): Promise<void> {
  const expected = sessionOf(c).get<string>(CSRF_SESSION_KEY);
  const actual = await tokenFromRequest(c);

  if (!expected || !actual || !timingSafeEqual(expected, actual)) {
    throw new HttpError(403, "Invalid CSRF token", { code: "csrf_token_mismatch" });
  }
}

export interface CsrfOptions {
  /** Skip verification for specific requests (a JWT API, for example). */
  exempt?: (c: AppContext) => boolean;
}

/**
 * CSRF middleware for requests that change data.
 *
 * By default this application exempts `/api/*`, because the API uses JWT or
 * an API token rather than the session cookie. Web routes that use the cookie
 * are protected automatically.
 */
export const csrfProtection = (options: CsrfOptions = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method.toUpperCase())) {
      await next();
      return;
    }

    if (options.exempt?.(c)) {
      await next();
      return;
    }

    await verifyCsrf(c);
    await next();
  });
