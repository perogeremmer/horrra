import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { RateLimiter } from "../../RateLimit/RateLimiter";
import type { AppContext, AppEnv } from "../context";

export interface RateLimitOptions {
  /** Pembeda antar endpoint, jadi limit login tidak bercampur dengan upload. */
  scope?: string;
  max?: number;
  windowSeconds?: number;
  /** Default: per IP klien. */
  key?: (c: AppContext) => string | Promise<string>;
}

/** IP klien di balik Cloudflare, proxy, atau lokal. */
export function clientIp(c: AppContext): string {
  const cloudflare = c.req.header("cf-connecting-ip");
  if (cloudflare) return cloudflare.trim();

  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";

  return c.req.header("x-real-ip")?.trim() || "local";
}

/** Kunci per user bila sudah login, kalau tidak per IP. */
export function userOrIpKey(c: AppContext): string {
  const user = c.get("user");
  return user ? `user:${user.id}` : `ip:${clientIp(c)}`;
}

/**
 * Rate limit middleware (fixed window).
 *
 *   app.post("/api/auth/login", rateLimit(container, { scope: "auth", max: 10 }), handler);
 *
 * Response selalu membawa `X-RateLimit-Limit`, `X-RateLimit-Remaining`, dan
 * `X-RateLimit-Reset`. Saat limit terlampaui: 429 + `Retry-After`.
 * Bila store gagal, request dilanjutkan (fail open) supaya tidak mematikan API.
 */
export const rateLimit = (container: AppContainer, options: RateLimitOptions = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { config, rateLimitStore } = container;
    const max = options.max ?? config.rateLimitMax;
    const windowSeconds = options.windowSeconds ?? config.rateLimitWindow;
    const scope = options.scope ?? "global";
    const identity = options.key ? await options.key(c) : `ip:${clientIp(c)}`;
    const key = `${scope}:${identity}`;

    let result;
    try {
      result = await new RateLimiter(rateLimitStore).attempt(key, max, windowSeconds);
    } catch (error) {
      console.error("[rate-limit] store gagal, request dilanjutkan", error);
      await next();
      return;
    }

    const resetAtSeconds = Math.ceil(result.resetAt.getTime() / 1000);
    c.header("x-ratelimit-limit", String(result.limit));
    c.header("x-ratelimit-remaining", String(result.remaining));
    c.header("x-ratelimit-reset", String(resetAtSeconds));

    if (!result.allowed) {
      const retryAfter = Math.max(1, resetAtSeconds - Math.floor(Date.now() / 1000));
      c.header("retry-after", String(retryAfter));

      return c.json(
        {
          error: {
            message: "Terlalu banyak request, coba lagi nanti",
            code: "rate_limited",
            retry_after: retryAfter,
          },
        },
        429,
      );
    }

    await next();
  });
