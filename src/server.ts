/**
 * Entry point untuk Bun (development & self-hosted).
 * Jalankan: `bun run dev` atau `bun run start`.
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createApp } from "../app/Kernel";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Migrator } from "../app/Database/Migrator";
import { MemoryQueueDriver } from "../app/Queue/drivers/MemoryQueueDriver";
import { loadConfig } from "../app/Support/config";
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
      ? `✓ migration dijalankan: ${applied.join(", ")}`
      : "✓ database sudah up-to-date",
  );
}

const queue = new MemoryQueueDriver();
queue.start(100);

const app = createApp({ config, db, queue });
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
  ➜ Environment  : ${config.env} (debug=${config.debug})

  Coba:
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
