/**
 * Cloudflare Workers entry point.
 * - HTTP  : Hono app
 * - Queue : consumer for Cloudflare Queues
 *
 * Deploy: `bun run deploy` (wrangler). Local: `bun run preview`.
 */
import type { AppHono } from "@horrra/core/Http/context";
import { createApp } from "../app/Kernel";
import type { D1DatabaseLike } from "@horrra/core/Database/drivers/D1Driver";
import { D1Driver } from "@horrra/core/Database/drivers/D1Driver";
import type { CloudflareQueueLike } from "@horrra/core/Queue/types";
import { CloudflareQueueDriver } from "@horrra/core/Queue/drivers/CloudflareQueueDriver";
import { consumeQueueBatch } from "@horrra/core/Queue/Consumer";
import { Migrator } from "@horrra/core/Database/Migrator";
import { createPortableSessionStore } from "@horrra/core/Session/factory";
import { CacheSessionStore } from "@horrra/core/Session/drivers/CacheSessionStore";
import { kvCacheStore, type KvNamespaceLike } from "@horrra/core/Cache/adapters";
import { MemoryCacheStore } from "@horrra/core/Cache/drivers/MemoryCacheStore";
import type { CacheStore } from "@horrra/core/Cache/types";
import { createMailDriver } from "@horrra/core/Mail/factory";
import { ConsoleLogChannel, JsonLogChannel } from "@horrra/core/Support/logger";
import type { SessionStore } from "@horrra/core/Session/types";
import { R2StorageDriver, type R2BucketLike } from "@horrra/core/Storage/drivers/R2StorageDriver";
import { MemoryStorageDriver } from "@horrra/core/Storage/drivers/MemoryStorageDriver";
import type { StorageDriver } from "@horrra/core/Storage/types";
import { DatabaseRateLimitStore } from "@horrra/core/RateLimit/drivers/DatabaseRateLimitStore";
import { createScheduler, defaultTasks } from "../app/Scheduler/tasks";
import type { Scheduler } from "@horrra/core/Scheduler/Scheduler";
import { loadConfig } from "@horrra/core/Support/config";
import { migrations } from "../database/migrations";

export interface WorkerEnv {
  DB: D1DatabaseLike;
  QUEUE: CloudflareQueueLike;
  /** Optional KV binding for SESSION_DRIVER=cache. */
  SESSIONS?: KvNamespaceLike;
  /** R2 binding for file uploads (image + PDF). */
  UPLOADS?: R2BucketLike;
  /** KV binding for the Cache facade (optional). */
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
  scheduler: Scheduler;
}

/** One scheduler per isolate; the tasks use the Database from the bootstrap. */
const scheduler: Scheduler = createScheduler(defaultTasks(), {
  lockTtlSeconds: 300,
});

export interface ScheduledControllerLike {
  cron: string;
  scheduledTime?: number;
}

/**
 * Sessions on Workers: D1 (default) or KV through the `SESSIONS` binding when
 * `SESSION_DRIVER=cache`. Redis over TCP is not available in this runtime.
 */
function createSessionStore(env: WorkerEnv, config: ReturnType<typeof loadConfig>): SessionStore {
  if (config.sessionDriver === "cache" && env.SESSIONS) {
    return new CacheSessionStore(kvCacheStore(env.SESSIONS));
  }

  return createPortableSessionStore(config);
}

/**
 * Storage on Workers: R2 when the binding is available, otherwise memory
 * (useful for `wrangler dev` without a bucket, data is lost on restart).
 */
/** Cache on Workers: KV when the `CACHE` binding exists, otherwise memory. */
function createCache(env: WorkerEnv, config: ReturnType<typeof loadConfig>): CacheStore {
  if (env.CACHE) return kvCacheStore(env.CACHE, { prefix: config.cachePrefix });

  return new MemoryCacheStore();
}

function createStorage(env: WorkerEnv): StorageDriver {
  if (env.UPLOADS) return new R2StorageDriver(env.UPLOADS);

  console.warn("[storage] UPLOADS binding is missing, using memory storage");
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

  const scheduler = createScheduler(defaultTasks(), {
    lockTtlSeconds: config.schedulerLockTtlSeconds,
  });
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
  return { app, db, queueMaxAttempts: config.queueMaxAttempts, scheduler };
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
    // The Hono ExecutionContext comes from @cloudflare/workers-types; cast so
    // tsconfig can keep using the Bun types without a global conflict.
    return app.fetch(request, env, ctx as never);
  },

  async queue(batch: Parameters<typeof consumeQueueBatch>[0], env: WorkerEnv): Promise<void> {
    const { queueMaxAttempts } = await bootstrap(env);
    await consumeQueueBatch(batch, { maxAttempts: queueMaxAttempts });
  },

  /**
   * Cron Trigger. `controller.cron` holds the expression from wrangler.toml,
   * and the matching tasks run in order. A failing task is logged and does
   * not make the other tasks fail.
   */
  async scheduled(
    controller: ScheduledControllerLike,
    env: WorkerEnv,
    ctx: ExecutionContextLike,
  ): Promise<void> {
    const { scheduler } = await bootstrap(env);

    const run = scheduler.run(controller.cron);
    ctx.waitUntil(run);

    const result = await run;
    console.log(
      `[cron] ${controller.cron}: ${result.results.length} tasks, ${result.failed} failed (${result.durationMs}ms)`,
    );
  },
};
