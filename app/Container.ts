import type { AppConfig } from "@horrra/core/Support/config";
import type { DatabaseDriver } from "@horrra/core/Database/types";
import type { QueueDriver } from "./Queue/types";
import type { SessionStore } from "./Session/types";
import type { StorageDriver } from "@horrra/core/Storage/types";
import type { RateLimitStore } from "./RateLimit/types";
import type { CacheStore } from "./Cache/types";
import type { MailDriver } from "./Mail/types";
import type { LogChannel } from "@horrra/core/Support/logger";

/**
 * Dependency container injected into the app.
 * Bun and Cloudflare Workers build different containers (different drivers),
 * but controllers/middleware/models stay the same.
 */
export interface AppContainer {
  config: AppConfig;
  db: DatabaseDriver;
  queue: QueueDriver;
  sessionStore: SessionStore;
  storage: StorageDriver;
  rateLimitStore: RateLimitStore;
  cache: CacheStore;
  mail: MailDriver;
  log: LogChannel;
}
