import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import { authModel } from "../../Auth/model";
import { route } from "../Router";
import { redirectTo } from "../redirect";
import type { AppEnv } from "../context";

/**
 * Session based guard for HTML routes.
 *
 * Unlike `authenticateSession` (which answers JSON for the API), this one
 * sends the browser to the login page and remembers where it wanted to go.
 */
export const authenticateWeb = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const session = c.get("session");
    const userId = session?.get<number | string>("user_id");

    const loginUrl = () => {
      const target = `${c.req.path}${new URL(c.req.url).search}`;
      return redirectTo(c, `${route("login.show")}?next=${encodeURIComponent(target)}`);
    };

    if (userId === undefined || userId === null || userId === "") return loginUrl();

    const user = await authModel().find(userId);
    if (!user) {
      session.invalidate();
      return loginUrl();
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
