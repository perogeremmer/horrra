import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import type { AppEnv } from "../context";
import { User, type UserRow } from "../../Models/User";

/**
 * Session based auth (cookie), the counterpart of `authenticateJwt`.
 *
 * Login/registration stores `user_id` in the session, so web routes can use
 * the cookie without sending a token on every request.
 */
export const authenticateSession = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const session = c.get("session");
    const userId = session?.get<number | string>("user_id");

    if (userId === undefined || userId === null || userId === "") {
      return c.json(
        { error: { message: "Not logged in (session not found)", code: "session_missing" } },
        401,
      );
    }

    const user = await User.find<UserRow>(userId);
    if (!user) {
      // The session points at a deleted user: clean it up.
      session.invalidate();
      return c.json(
        {
          error: {
            message: "The user in this session no longer exists",
            code: "session_invalid",
          },
        },
        401,
      );
    }

    c.set("user", {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      via: "session",
    });

    await next();
  });

/** Re-export the container so route usage stays consistent with other middleware. */
export type { AppContainer };
