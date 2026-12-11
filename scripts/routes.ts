/**
 * Daftar route yang terdaftar (analog `php artisan route:list`).
 *
 *   bun run routes
 *   horrra route:list
 *
 * Aplikasi dibuat dengan driver di memori, jadi perintah ini tidak menyentuh
 * database atau storage proyek.
 */
import { createApp } from "../app/Kernel";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { MemoryQueueDriver } from "../app/Queue/drivers/MemoryQueueDriver";
import { DatabaseSessionStore } from "../app/Session/drivers/DatabaseSessionStore";
import { MemoryStorageDriver } from "../app/Storage/drivers/MemoryStorageDriver";
import { DatabaseRateLimitStore } from "../app/RateLimit/drivers/DatabaseRateLimitStore";
import { MemoryCacheStore } from "../app/Cache/drivers/MemoryCacheStore";
import { MemoryMailDriver } from "../app/Mail/drivers/MemoryMailDriver";
import { MemoryLogChannel } from "../app/Support/logger";
import { loadConfig } from "../app/Support/config";
import { namedRoutes } from "../app/Http/Router";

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

// Deteksi drift: nama yang menunjuk route yang tidak terdaftar lagi.
const orphaned = namedRoutes
  .all()
  .filter((item) => !registered.has(`${item.method} ${item.path}`));

console.log(`\n${rows.length} route, ${names.size} bernama`);

if (orphaned.length > 0) {
  console.error("\nNama route tanpa route terdaftar:");
  for (const item of orphaned) {
    console.error(`  ${item.name} -> ${item.method} ${item.path}`);
  }
  process.exitCode = 1;
}

db.close();
