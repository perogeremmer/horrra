import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";
import type { AppConfig } from "../../Support/config";

function extractToken(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const bearer = header.match(/^Bearer\s+(.+)$/i);
  return bearer ? bearer[1] : header;
}

/**
 * Middleware auth sederhana berbasis token.
 * Kirim `Authorization: Bearer <APP_API_TOKEN>` (atau header `x-api-token`).
 * Ganti dengan JWT/session sesuai kebutuhan.
 */
export const authenticate = (config: AppConfig) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const token =
      extractToken(c.req.header("authorization")) ?? c.req.header("x-api-token");

    if (!token) {
      return c.json(
        {
          error: {
            message: "Unauthorized: token tidak ditemukan",
            hint: "Kirim header Authorization: Bearer <token>",
          },
        },
        401,
      );
    }

    if (config.apiToken && token !== config.apiToken) {
      return c.json({ error: { message: "Unauthorized: token salah" } }, 401);
    }

    await next();
  });
