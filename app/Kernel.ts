import { Hono } from "hono";
import type { AppContainer } from "./Container";
import type { AppEnv, AppHono } from "./Http/context";
import { Database } from "./Database/Database";
import { Cache } from "./Cache/Cache";
import { Mail } from "./Mail/Mail";
import { refreshTokens } from "./Auth/RefreshTokens";
import { Crypt } from "./Support/Crypt";
import { Lang } from "./Support/lang";
import { Log } from "./Support/logger";
import { Queue } from "./Queue/Queue";
import { registerMiddleware } from "./Http/Middleware";
import { registerWebRoutes } from "../routes/web";
import { registerApiRoutes } from "../routes/api";

export type { AppContainer };

/**
 * Application kernel: wiring container -> middleware -> routes.
 * Used by src/server.ts (Bun), src/worker.ts (Cloudflare), and tests.
 */
export function createApp(container: AppContainer): AppHono {
  Database.use(container.db);
  Queue.use(container.queue);
  Cache.use(container.cache);
  Mail.use(container.mail);
  Crypt.use(container.config.appKey);
  refreshTokens.configure(container.config.refreshTtlSeconds);
  Lang.use(container.config.locale, container.config.fallbackLocale);
  Log.use(container.log);

  const app = new Hono<AppEnv>();

  registerMiddleware(app, container);
  registerWebRoutes(app, container);
  registerApiRoutes(app, container);

  return app;
}
