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
import { loadConfig } from "../app/Support/config";
import { migrations } from "../database/migrations";

export interface WorkerEnv {
  DB: D1DatabaseLike;
  QUEUE: CloudflareQueueLike;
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

  const app = createApp({ config, db, queue });
  return { app, db };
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
    await bootstrap(env);
    await consumeQueueBatch(batch);
  },
};
