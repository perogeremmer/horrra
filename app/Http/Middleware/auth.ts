import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";
import type { AppConfig } from "@horrra/core/Support/config";

function extractToken(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const bearer = header.match(/^Bearer\s+(.+)$/i);
  return bearer ? bearer[1] : header;
}

/**
 * Simple token based auth middleware.
 * Send `Authorization: Bearer <APP_API_TOKEN>` (or the `x-api-token` header).
 * Replace this with JWT/session auth as needed.
 */
export const authenticate = (config: AppConfig) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const token =
      extractToken(c.req.header("authorization")) ?? c.req.header("x-api-token");

    if (!token) {
      return c.json(
        {
          error: {
            message: "Unauthorized: token not found",
            hint: "Send an Authorization: Bearer <token> header",
          },
        },
        401,
      );
    }

    if (config.apiToken && token !== config.apiToken) {
      return c.json({ error: { message: "Unauthorized: invalid token" } }, 401);
    }

    await next();
  });
