import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";

export interface LoggerOptions {
  enabled?: boolean;
}

/**
 * Logger request sederhana: method, path, status, durasi.
 */
export const requestLogger = (options: LoggerOptions = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (options.enabled === false) {
      await next();
      return;
    }

    const started = performance.now();
    await next();
    const duration = (performance.now() - started).toFixed(1);
    const requestId = c.get("requestId") ?? "-";
    const status = c.res?.status ?? 0;
    console.log(
      `[http] ${c.req.method} ${c.req.path} ${status} ${duration}ms req=${requestId}`,
    );
  });
