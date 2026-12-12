import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { rememberTokens } from "../../Auth/RememberTokens";
import { authModel } from "../../Auth/model";
import { clientIp } from "./rateLimit";
import { forgetCookie, writeCookie } from "../cookies";
import { Log } from "@horrra/core/Support/logger";
import type { AppEnv } from "../context";

/**
 * Restore a login from the remember-me cookie.
 *
 * Runs after the session middleware: when the cookie carries no session user
 * but a valid remember token exists, a session is created from it and the
 * remember token is rotated.
 */
export const restoreRememberedLogin = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { config } = container;
    const session = c.get("session");
    const cookieValue = c.req.header("cookie")?.match(
      new RegExp(`(?:^|;\\s*)${config.rememberCookie}=([^;]+)`),
    )?.[1];

    if (!session || session.get("user_id") || !cookieValue) {
      await next();
      return;
    }

    try {
      const restored = await rememberTokens.consume(
        decodeURIComponent(cookieValue),
        { userAgent: c.req.header("user-agent"), ip: clientIp(c) },
        config.rememberTtlSeconds,
      );

      if (!restored) {
        forgetCookie(c, config, config.rememberCookie);
        await next();
        return;
      }

      const user = await authModel().find(restored.userId);
      if (!user) {
        forgetCookie(c, config, config.rememberCookie);
        await next();
        return;
      }

      session.regenerate();
      session.set("user_id", user.id);
      c.set("user", {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        via: "remember",
      });

      writeCookie(c, config, config.rememberCookie, restored.token.cookieValue, {
        maxAge: restored.token.ttlSeconds,
      });
    } catch (error) {
      Log.error("failed to restore the remember token", { error: String(error) });
    }

    await next();
  });
