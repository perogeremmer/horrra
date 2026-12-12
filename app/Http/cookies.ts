import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppConfig } from "@horrra/core/Support/config";
import type { AppContext } from "./context";

export interface CookieOptions {
  path?: string;
  maxAge?: number;
  httpOnly?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
  domain?: string;
  secure?: boolean;
}

/**
 * Safe cookie defaults: HttpOnly, SameSite=Lax, Secure in production.
 * `secure` is derived from the config because `localhost` does not use HTTPS.
 */
function defaults(config: AppConfig, options: CookieOptions = {}): Required<CookieOptions> {
  return {
    path: options.path ?? "/",
    maxAge: options.maxAge ?? 60 * 60 * 24 * 30,
    httpOnly: options.httpOnly ?? true,
    sameSite: options.sameSite ?? "Lax",
    domain: options.domain ?? "",
    secure: options.secure ?? config.env === "production",
  };
}

export function readCookie(c: AppContext, name: string): string | undefined {
  return getCookie(c, name);
}

export function writeCookie(
  c: AppContext,
  config: AppConfig,
  name: string,
  value: string,
  options: CookieOptions = {},
): void {
  setCookie(c, name, value, defaults(config, options));
}

export function forgetCookie(c: AppContext, config: AppConfig, name: string): void {
  const { path, secure, domain } = defaults(config);

  deleteCookie(c, name, { path, secure, domain: domain || undefined });
}
