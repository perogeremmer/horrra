import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";

/**
 * Gives every request a request id (used by the logger and the response).
 */
export const requestId = () =>
  createMiddleware<AppEnv>(async (c, next) => {
    const incoming = c.req.header("x-request-id");
    c.set("requestId", incoming && incoming.length <= 128 ? incoming : crypto.randomUUID());
    await next();
  });
