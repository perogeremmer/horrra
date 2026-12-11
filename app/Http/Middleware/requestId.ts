import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";

/**
 * Memberi setiap request sebuah request id (dipakai logger & response).
 */
export const requestId = () =>
  createMiddleware<AppEnv>(async (c, next) => {
    const incoming = c.req.header("x-request-id");
    c.set("requestId", incoming && incoming.length <= 128 ? incoming : crypto.randomUUID());
    await next();
  });
