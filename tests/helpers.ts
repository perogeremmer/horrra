import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Migrator } from "../app/Database/Migrator";
import { MemoryQueueDriver } from "../app/Queue/drivers/MemoryQueueDriver";
import { createApp } from "../app/Kernel";
import { loadConfig, type AppConfig } from "../app/Support/config";
import { migrations } from "../database/migrations";

export interface TestContext {
  app: ReturnType<typeof createApp>;
  db: BunSqliteDriver;
  queue: MemoryQueueDriver;
  migrator: Migrator;
  config: AppConfig;
  authHeaders: Record<string, string>;
}

/**
 * Membuat app lengkap dengan SQLite in-memory + migration + queue in-memory.
 * Tidak menjalankan server: test memakai `app.request()`.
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
  const app = createApp({ config, db, queue });

  return {
    app,
    db,
    queue,
    migrator,
    config,
    authHeaders: { authorization: `Bearer ${config.apiToken}` },
  };
}

export function jsonRequest(body: unknown, headers: Record<string, string> = {}) {
  return {
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}
