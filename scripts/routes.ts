/**
 * List the registered routes (the equivalent of `php artisan route:list`).
 *
 *   bun run routes
 *   horrra route:list
 *
 * The app is built with in-memory drivers, so this command never touches the
 * project database or storage.
 */
import { createApp } from "../app/Kernel";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { MemoryQueueDriver } from "@horrra/core/Queue/drivers/MemoryQueueDriver";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { MemoryStorageDriver } from "@horrra/core/Storage/drivers/MemoryStorageDriver";
import { DatabaseRateLimitStore } from "@horrra/core/RateLimit/drivers/DatabaseRateLimitStore";
import { MemoryCacheStore } from "@horrra/core/Cache/drivers/MemoryCacheStore";
import { MemoryMailDriver } from "@horrra/core/Mail/drivers/MemoryMailDriver";
import { MemoryLogChannel } from "@horrra/core/Support/logger";
import { loadConfig } from "@horrra/core/Support/config";
import { namedRoutes } from "@horrra/core/Http/Router";

const config = loadConfig({ APP_ENV: "test", APP_AUTO_MIGRATE: "0" });
const db = new BunSqliteDriver(":memory:");

const app = createApp({
  config,
  db,
  queue: new MemoryQueueDriver(),
  sessionStore: new DatabaseSessionStore(),
  storage: new MemoryStorageDriver(),
  rateLimitStore: new DatabaseRateLimitStore(),
  cache: new MemoryCacheStore(),
  mail: new MemoryMailDriver(),
  log: new MemoryLogChannel(),
});

const names = new Map(namedRoutes.all().map((item) => [`${item.method} ${item.path}`, item.name]));
const registered = new Set(app.routes.map((item) => `${item.method} ${item.path}`));

const rows = app.routes
  .map((item) => ({
    method: item.method,
    path: item.path,
    name: names.get(`${item.method} ${item.path}`) ?? "",
  }))
  .sort((left, right) => left.path.localeCompare(right.path) || left.method.localeCompare(right.method));

const methodWidth = Math.max(...rows.map((row) => row.method.length), "METHOD".length);
const pathWidth = Math.max(...rows.map((row) => row.path.length), "PATH".length);

console.log(`${"METHOD".padEnd(methodWidth)}  ${"PATH".padEnd(pathWidth)}  NAME`);
console.log(`${"-".repeat(methodWidth)}  ${"-".repeat(pathWidth)}  ${"-".repeat(16)}`);

for (const row of rows) {
  console.log(`${row.method.padEnd(methodWidth)}  ${row.path.padEnd(pathWidth)}  ${row.name}`);
}

// Drift detection: names that point at a route which is no longer registered.
const orphaned = namedRoutes
  .all()
  .filter((item) => !registered.has(`${item.method} ${item.path}`));

console.log(`\n${rows.length} routes, ${names.size} named`);

if (orphaned.length > 0) {
  console.error("\nRoute names without a registered route:");
  for (const item of orphaned) {
    console.error(`  ${item.name} -> ${item.method} ${item.path}`);
  }
  process.exitCode = 1;
}

db.close();
