import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { Session } from "../../Session/Session";
import { Log } from "../../Support/logger";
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
  });
