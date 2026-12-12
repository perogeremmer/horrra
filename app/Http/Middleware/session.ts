import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { Session } from "@horrra/core/Session/Session";
import type { SessionStore } from "@horrra/core/Session/types";
import { Log } from "@horrra/core/Support/logger";
import type { AppEnv } from "../context";

/**
 * Global session middleware.
 *
 * The cookie only carries the session id (HttpOnly, SameSite=Lax, Secure in
 * production). The session contents are read once at the start of the request
 * and only written back when something changed, so requests without a session
 * never touch the store.
 */
export const session = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { config, sessionStore } = container;

    const { session: current } = await Session.start(sessionStore, {
      id: getCookie(c, config.sessionCookie),
      ttlSeconds: config.sessionTtlSeconds,
    });

    c.set("session", current);
    const existing = current.isExisting();

    await next();

    // Sliding expiration: an active session gets a fresh expiry and cookie.
    if (config.sessionSliding && existing && !current.isDestroyed()) current.touch();

    const destroyed = current.isDestroyed();
    const shouldSetCookie = destroyed || current.isDirty() || current.wasRegenerated();

    try {
      await current.save();
    } catch (error) {
      Log.error("failed to save session", { error: String(error) });
    }

    const secure = config.env === "production";

    if (destroyed) {
      deleteCookie(c, config.sessionCookie, { path: "/", secure });
      return;
    }

    if (shouldSetCookie) {
      setCookie(c, config.sessionCookie, current.getId(), {
        httpOnly: true,
        sameSite: "Lax",
        path: "/",
        secure,
        maxAge: config.sessionTtlSeconds,
      });
    }

    // Laravel style lottery: occasionally clean up expired sessions on the
    // request path, so the store does not grow between scheduled prunes.
    const [chance, total] = config.sessionLottery;
    if (chance > 0 && total > 0 && Math.floor(Math.random() * total) < chance) {
      const store = sessionStore as SessionStore & { prune?: () => Promise<number> };
      if (typeof store.prune === "function") {
        const prune = store.prune().catch((error: unknown) => {
          Log.error("session prune failed", { error: String(error) });
          return 0;
        });

        try {
          c.executionCtx.waitUntil(prune);
        } catch {
          await prune;
        }
      }
    }
  });
