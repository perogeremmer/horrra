import { createMiddleware } from "hono/factory";
import { randomToken, timingSafeEqual } from "../Support/encoding";
import { HttpError } from "../Support/HttpError";
import type { AppContext, AppEnv } from "./context";

/** Nama sesi tempat token disimpan, dan header/field yang membawanya. */
export const CSRF_SESSION_KEY = "_csrf";
export const CSRF_HEADER = "x-csrf-token";
export const CSRF_FIELD = "_token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function sessionOf(c: AppContext) {
  const session = c.get("session");
  if (!session) {
    throw new Error("CSRF butuh middleware session. Daftarkan session() sebelum csrfProtection().");
  }
  return session;
}

/**
 * Token CSRF untuk request ini. Dibuat sekali lalu disimpan di session,
 * sehingga stabil selama session hidup (misalnya untuk beberapa form).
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
    // Hono menyimpan hasil parse, jadi body tetap bisa dibaca handler.
    const body = await c.req.parseBody().catch(() => undefined);
    const value = body?.[CSRF_FIELD];
    return typeof value === "string" ? value : undefined;
  }

  return undefined;
}

/**
 * Cocokkan token dari header `x-csrf-token` atau field `_token` dengan token
 * di session. Perbandingan memakai waktu konstan.
 */
export async function verifyCsrf(c: AppContext): Promise<void> {
  const expected = sessionOf(c).get<string>(CSRF_SESSION_KEY);
  const actual = await tokenFromRequest(c);

  if (!expected || !actual || !timingSafeEqual(expected, actual)) {
    throw new HttpError(403, "CSRF token tidak valid", { code: "csrf_token_mismatch" });
  }
}

export interface CsrfOptions {
  /** Lewati verifikasi untuk request tertentu (misalnya API ber-JWT). */
  exempt?: (c: AppContext) => boolean;
}

/**
 * Middleware CSRF untuk request yang mengubah data.
 *
 * Default aplikasi ini mengecualikan `/api/*`, karena API memakai JWT atau
 * token API, bukan cookie session. Route web yang memakai cookie otomatis
 * dilindungi.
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
