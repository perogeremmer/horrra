import { Hono } from "hono";
import type { AppContainer } from "@horrra/core/Container";
import type { AppEnv, AppHono } from "@horrra/core/Http/context";
import { Database } from "@horrra/core/Database/Database";
import { Cache } from "@horrra/core/Cache/Cache";
import { Mail } from "@horrra/core/Mail/Mail";
import { refreshTokens } from "@horrra/core/Auth/RefreshTokens";
import { Crypt } from "@horrra/core/Support/Crypt";
import { Lang, registerCatalogs } from "@horrra/core/Support/lang";
import { catalogs } from "./Lang";
// @web:start
import { registerTemplates } from "@horrra/core/Views/view";
import { templates } from "../resources/views/generated/templates";
// @web:end
import { Log } from "@horrra/core/Support/logger";
import { Queue } from "@horrra/core/Queue/Queue";
import { useAuthModel } from "@horrra/core/Auth/model";
import { User } from "./Models/User";
import { registerMiddleware } from "@horrra/core/Http/Middleware";
// @web:start
import { registerWebRoutes } from "../routes/web";
// @web:end
import { registerApiRoutes } from "../routes/api";

export type { AppContainer };

/**
 * Application kernel: wiring container -> middleware -> routes.
 * Used by src/server.ts (Bun), src/worker.ts (Cloudflare), and tests.
 */
export function createApp(container: AppContainer): AppHono {
  // The framework middleware resolves users through this contract instead of
  // importing the app model, the same role config/auth.php plays in Laravel.
  useAuthModel(User);

  Database.use(container.db);
  Queue.use(container.queue);
  Cache.use(container.cache);
  Mail.use(container.mail);
  Crypt.use(container.config.appKey);
  refreshTokens.configure(container.config.refreshTtlSeconds);
  registerCatalogs(catalogs);
  // @web:start
  registerTemplates(templates as Record<string, unknown>);
  // @web:end
  Lang.use(container.config.locale, container.config.fallbackLocale);
  Log.use(container.log);

  const app = new Hono<AppEnv>();

  registerMiddleware(app, container);
  // @web:start
  registerWebRoutes(app, container);
  // @web:end
  registerApiRoutes(app, container);

  return app;
}
