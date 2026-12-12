import { createMiddleware } from "hono/factory";
import { Log } from "@horrra/core/Support/logger";
import type { AppEnv } from "../context";

export interface LoggerOptions {
  enabled?: boolean;
}

/**
 * Simple request logger: method, path, status, duration.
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
    Log.info(`${c.req.method} ${c.req.path} ${status} ${duration}ms`, {
      method: c.req.method,
      path: c.req.path,
      status,
      durationMs: Number(duration),
      requestId,
    });
  });
