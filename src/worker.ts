/**
 * Entry point Cloudflare Workers.
 * - HTTP  : Hono app
 * - Queue : consumer untuk Cloudflare Queues
 *
 * Deploy: `bun run deploy` (wrangler). Local: `bun run preview`.
 */
import type { AppHono } from "../app/Http/context";
import { createApp } from "../app/Kernel";
import type { D1DatabaseLike } from "../app/Database/drivers/D1Driver";
import { D1Driver } from "../app/Database/drivers/D1Driver";
import type { CloudflareQueueLike } from "../app/Queue/types";
import { CloudflareQueueDriver } from "../app/Queue/drivers/CloudflareQueueDriver";
import { consumeQueueBatch } from "../app/Queue/Consumer";
import { Migrator } from "../app/Database/Migrator";
import { createPortableSessionStore } from "../app/Session/factory";
import { CacheSessionStore } from "../app/Session/drivers/CacheSessionStore";
import { kvCacheStore, type KvNamespaceLike } from "../app/Cache/adapters";
import { MemoryCacheStore } from "../app/Cache/drivers/MemoryCacheStore";
import type { CacheStore } from "../app/Cache/types";
import { createMailDriver } from "../app/Mail/factory";
import { ConsoleLogChannel, JsonLogChannel } from "../app/Support/logger";
import type { SessionStore } from "../app/Session/types";
import { R2StorageDriver, type R2BucketLike } from "../app/Storage/drivers/R2StorageDriver";
import { MemoryStorageDriver } from "../app/Storage/drivers/MemoryStorageDriver";
import type { StorageDriver } from "../app/Storage/types";
import { DatabaseRateLimitStore } from "../app/RateLimit/drivers/DatabaseRateLimitStore";
import { createScheduler } from "../app/Scheduler/tasks";
import type { Scheduler } from "../app/Scheduler/Scheduler";
import { loadConfig } from "../app/Support/config";
import { migrations } from "../database/migrations";

export interface WorkerEnv {
  DB: D1DatabaseLike;
  QUEUE: CloudflareQueueLike;
  /** Binding KV opsional untuk SESSION_DRIVER=cache. */
  SESSIONS?: KvNamespaceLike;
  /** Binding R2 untuk upload file (image + PDF). */
  UPLOADS?: R2BucketLike;
  /** Binding KV untuk facade Cache (opsional). */
  CACHE?: KvNamespaceLike;
  APP_NAME?: string;
  APP_ENV?: string;
  APP_DEBUG?: string;
  APP_API_TOKEN?: string;
  APP_AUTO_MIGRATE?: string;
  APP_QUEUE_NAME?: string;
  [key: string]: unknown;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

interface Instance {
  app: AppHono;
  db: D1Driver;
  queueMaxAttempts: number;
}

/** Satu scheduler per isolate; tugas memakai Database di dalam bootstrap. */
const scheduler: Scheduler = createScheduler();

export interface ScheduledControllerLike {
  cron: string;
  scheduledTime?: number;
}

/**
 * Session di Workers: D1 (default) atau KV lewat binding `SESSIONS`
 * bila `SESSION_DRIVER=cache`. Redis TCP tidak tersedia di runtime ini.
 */
function createSessionStore(env: WorkerEnv, config: ReturnType<typeof loadConfig>): SessionStore {
  if (config.sessionDriver === "cache" && env.SESSIONS) {
    return new CacheSessionStore(kvCacheStore(env.SESSIONS));
  }

  return createPortableSessionStore(config);
}

/**
 * Storage di Workers: R2 bila binding tersedia, kalau tidak memori
 * (berguna untuk `wrangler dev` tanpa bucket, data hilang saat restart).
 */
/** Cache di Workers: KV bila ada binding `CACHE`, kalau tidak memori. */
function createCache(env: WorkerEnv, config: ReturnType<typeof loadConfig>): CacheStore {
  if (env.CACHE) return kvCacheStore(env.CACHE, { prefix: config.cachePrefix });

  return new MemoryCacheStore();
}

function createStorage(env: WorkerEnv): StorageDriver {
  if (env.UPLOADS) return new R2StorageDriver(env.UPLOADS);

  console.warn("[storage] binding UPLOADS tidak ada, memakai storage memori");
  return new MemoryStorageDriver();
}

let instance: Instance | undefined;
let booting: Promise<Instance> | undefined;

async function createInstance(env: WorkerEnv): Promise<Instance> {
  const config = loadConfig(env as Record<string, string | undefined>);
  const db = new D1Driver(env.DB);
  const queue = new CloudflareQueueDriver(env.QUEUE);

  if (config.autoMigrate) {
    const applied = await new Migrator(db).migrate(migrations);
    if (applied.length > 0) {
      console.log(`✓ migration (D1): ${applied.join(", ")}`);
    }
  }

  const sessionStore = createSessionStore(env, config);
  const storage = createStorage(env);
  const rateLimitStore = new DatabaseRateLimitStore();
  const cache = createCache(env, config);
  const mail = createMailDriver(config);
  const log = config.logChannel === "json" ? new JsonLogChannel() : new ConsoleLogChannel();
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
  return { app, db, queueMaxAttempts: config.queueMaxAttempts };
}

function bootstrap(env: WorkerEnv): Promise<Instance> {
  if (instance) return Promise.resolve(instance);
  if (!booting) {
    booting = createInstance(env)
      .then((created) => {
        instance = created;
        return created;
      })
      .finally(() => {
        booting = undefined;
      });
  }
  return booting;
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContextLike,
  ): Promise<Response> {
    const { app } = await bootstrap(env);
    // ExecutionContext Hono berasal dari @cloudflare/workers-types; cast agar
    // tsconfig bisa tetap memakai tipe Bun tanpa konflik global.
    return app.fetch(request, env, ctx as never);
  },

  async queue(batch: Parameters<typeof consumeQueueBatch>[0], env: WorkerEnv): Promise<void> {
    const { queueMaxAttempts } = await bootstrap(env);
    await consumeQueueBatch(batch, { maxAttempts: queueMaxAttempts });
  },

  /**
   * Cron Trigger. `controller.cron` berisi ekspresi dari wrangler.toml, dan
   * tugas yang cocok dijalankan berurutan. Kegagalan satu tugas dicatat,
   * tidak menggagalkan tugas lain.
   */
  async scheduled(
    controller: ScheduledControllerLike,
    env: WorkerEnv,
    ctx: ExecutionContextLike,
  ): Promise<void> {
    await bootstrap(env);

    const run = scheduler.run(controller.cron);
    ctx.waitUntil(run);

    const result = await run;
    console.log(
      `[cron] ${controller.cron}: ${result.results.length} tugas, ${result.failed} gagal (${result.durationMs}ms)`,
    );
  },
};
