import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { Session } from "../../Session/Session";
import { Log } from "../../Support/logger";
import type { AppEnv } from "../context";

/**
 * Middleware session global.
 *
 * Cookie hanya membawa id session (HttpOnly, SameSite=Lax, Secure di
 * production). Isi session dibaca sekali di awal request dan hanya ditulis
 * kembali bila ada perubahan, jadi request tanpa session tidak menyentuh store.
 */
export const session = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { config, sessionStore } = container;

    const { session: current } = await Session.start(sessionStore, {
      id: getCookie(c, config.sessionCookie),
      ttlSeconds: config.sessionTtlSeconds,
    });

    c.set("session", current);

    await next();

    const destroyed = current.isDestroyed();
    const shouldSetCookie = destroyed || current.isDirty() || current.wasRegenerated();

    try {
      await current.save();
    } catch (error) {
      Log.error("session gagal disimpan", { error: String(error) });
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
