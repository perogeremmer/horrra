/**
 * Entry point for Bun (development & self-hosted).
 * Run: `bun run dev` or `bun run start`.
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createApp } from "../app/Kernel";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Migrator } from "@horrra/core/Database/Migrator";
import { MemoryQueueDriver } from "@horrra/core/Queue/drivers/MemoryQueueDriver";
import { createPortableSessionStore } from "@horrra/core/Session/factory";
import { FileSessionStore } from "@horrra/core/Session/drivers/FileSessionStore";
import { CacheSessionStore } from "@horrra/core/Session/drivers/CacheSessionStore";
import { bunRedisCacheStore } from "@horrra/core/Cache/adapters";
import { MemoryCacheStore } from "@horrra/core/Cache/drivers/MemoryCacheStore";
import type { CacheStore } from "@horrra/core/Cache/types";
import { createMailDriver } from "@horrra/core/Mail/factory";
import { ConsoleLogChannel, JsonLogChannel } from "@horrra/core/Support/logger";
import type { SessionStore } from "@horrra/core/Session/types";
import { LocalStorageDriver } from "@horrra/core/Storage/drivers/LocalStorageDriver";
import { DatabaseRateLimitStore } from "@horrra/core/RateLimit/drivers/DatabaseRateLimitStore";
import { loadConfig } from "@horrra/core/Support/config";
import { migrations } from "../database/migrations";

const config = loadConfig();
const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";

if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
const migrator = new Migrator(db);

if (config.autoMigrate) {
  const applied = await migrator.migrate(migrations);
  console.log(
    applied.length > 0
      ? `✓ migrations applied: ${applied.join(", ")}`
      : "✓ database is already up to date",
  );
}

const queue = new MemoryQueueDriver({
  maxAttempts: config.queueMaxAttempts,
  backoffSeconds: config.queueBackoffSeconds,
});
queue.start(100);

/**
 * Sessions on Bun: `file` for development without a database, `cache` for
 * Redis through `Bun.RedisClient` (no dependency), everything else portable.
 */
function createSessionStore(): SessionStore {
  if (config.sessionDriver === "file") {
    return new FileSessionStore(config.sessionFilesDir);
  }

  if (config.sessionDriver === "cache") {
    const url = process.env.SESSION_REDIS_URL;
    if (!url) {
      throw new Error(
        "SESSION_DRIVER=cache requires SESSION_REDIS_URL (example: redis://localhost:6379). " +
          "Use SESSION_DRIVER=database or file when there is no Redis.",
      );
    }
    return new CacheSessionStore(bunRedisCacheStore(new Bun.RedisClient(url)));
  }

  return createPortableSessionStore(config);
}

const sessionStore = createSessionStore();

/**
 * Cache: Redis through `Bun.RedisClient` when `CACHE_REDIS_URL` is set,
 * otherwise the process memory (good enough for development).
 */
function createCache(): CacheStore {
  const redisUrl = process.env.CACHE_REDIS_URL;

  if (redisUrl) {
    return bunRedisCacheStore(new Bun.RedisClient(redisUrl), { prefix: config.cachePrefix });
  }

  return new MemoryCacheStore();
}

const cache = createCache();
const mail = createMailDriver(config);
const log = config.logChannel === "json" ? new JsonLogChannel() : new ConsoleLogChannel();
const storage = new LocalStorageDriver(config.uploadDir);
const rateLimitStore = new DatabaseRateLimitStore();

const app = createApp({
  config,
  db,
  queue,
  sessionStore,
  storage,
  rateLimitStore,
  cache,
  mail,
  log,
});
const port = Number(process.env.PORT ?? 3000);

const server = Bun.serve({
  port,
  development: config.debug,
  fetch: app.fetch,
});

console.log(`
  ${config.name}
  ➜ Bun server   : http://localhost:${server.port}
  ➜ DB           : ${dbFile} (${db.name})
  ➜ Queue        : ${queue.name}
  ➜ Session      : ${sessionStore.name}
  ➜ Storage      : ${storage.name} (${config.uploadDir})
  ➜ Cache        : ${cache.name}
  ➜ Mail         : ${mail.name}
  ➜ Rate limit   : ${rateLimitStore.name} (${config.rateLimitMax}/${config.rateLimitWindow}s)
  ➜ Environment  : ${config.env} (debug=${config.debug})

  Try:
    curl http://localhost:${server.port}/api/health
    curl -H "Authorization: Bearer ${config.apiToken}" http://localhost:${server.port}/api/users
`);

function shutdown(): void {
  console.log("\n⏻  shutdown...");
  queue.stop();
  server.stop();
  db.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
