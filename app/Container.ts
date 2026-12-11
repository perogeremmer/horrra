import type { AppConfig } from "./Support/config";
import type { DatabaseDriver } from "./Database/types";
import type { QueueDriver } from "./Queue/types";
import type { SessionStore } from "./Session/types";
import type { StorageDriver } from "./Storage/types";
import type { RateLimitStore } from "./RateLimit/types";
import type { CacheStore } from "./Cache/types";
import type { MailDriver } from "./Mail/types";
import type { LogChannel } from "./Support/logger";

/**
 * Dependency container yang disuntikkan ke app.
 * Bun dan Cloudflare Workers membuat container berbeda (driver beda),
 * tetapi controller/middleware/model tetap sama.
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
