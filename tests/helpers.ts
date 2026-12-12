import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Migrator } from "@horrra/core/Database/Migrator";
import { MemoryQueueDriver } from "@horrra/core/Queue/drivers/MemoryQueueDriver";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { MemoryStorageDriver } from "@horrra/core/Storage/drivers/MemoryStorageDriver";
import { MemoryRateLimitStore } from "@horrra/core/RateLimit/drivers/MemoryRateLimitStore";
import { MemoryCacheStore } from "@horrra/core/Cache/drivers/MemoryCacheStore";
import { MemoryMailDriver } from "@horrra/core/Mail/drivers/MemoryMailDriver";
import { MemoryLogChannel } from "@horrra/core/Support/logger";
import { createApp } from "../app/Kernel";
import type { AppContainer } from "@horrra/core/Container";
import { loadConfig, type AppConfig } from "@horrra/core/Support/config";
import { migrations } from "../database/migrations";

export interface TestContext {
  app: ReturnType<typeof createApp>;
  db: BunSqliteDriver;
  queue: MemoryQueueDriver;
  migrator: Migrator;
  config: AppConfig;
  sessionStore: DatabaseSessionStore;
  storage: MemoryStorageDriver;
  rateLimitStore: MemoryRateLimitStore;
  cacheStore: MemoryCacheStore;
  mail: MemoryMailDriver;
  log: MemoryLogChannel;
  container: AppContainer;
  authHeaders: Record<string, string>;
}

/**
 * Builds the full app with in-memory SQLite + migrations + an in-memory queue.
 * Does not start a server: the tests use `app.request()`.
 */
export async function createTestContext(env: Record<string, string> = {}): Promise<TestContext> {
  const db = new BunSqliteDriver(":memory:");

  const config = loadConfig({
    APP_ENV: "test",
    APP_DEBUG: "0",
    APP_API_TOKEN: "test-token",
    APP_AUTO_MIGRATE: "0",
    ...env,
  });

  const migrator = new Migrator(db);
  await migrator.migrate(migrations);

  const queue = new MemoryQueueDriver();
  const sessionStore = new DatabaseSessionStore();
  const storage = new MemoryStorageDriver();
  const rateLimitStore = new MemoryRateLimitStore();
  const cacheStore = new MemoryCacheStore();
  const mail = new MemoryMailDriver();
  const log = new MemoryLogChannel();
  const container: AppContainer = {
    config,
    db,
    queue,
    sessionStore,
    storage,
    rateLimitStore,
    cache: cacheStore,
    mail,
    log,
  };
  const app = createApp(container);

  return {
    app,
    db,
    queue,
    migrator,
    config,
    sessionStore,
    storage,
    rateLimitStore,
    cacheStore,
    mail,
    log,
    container,
    authHeaders: { authorization: `Bearer ${config.apiToken}` },
  };
}

export function jsonRequest(body: unknown, headers: Record<string, string> = {}) {
  return {
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}
