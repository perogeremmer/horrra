/**
 * Run the scheduled tasks from the CLI (Bun).
 *
 *   bun run schedule                          # every task once
 *   bun run schedule --cron="0 * * * *"       # tasks for one cron expression
 *
 * On Cloudflare these tasks run automatically through the `scheduled()`
 * handler, driven by `[triggers] crons` in wrangler.toml.
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../database/migrations";
import { createScheduler, defaultTasks } from "../app/Scheduler/tasks";
import { loadConfig } from "@horrra/core/Support/config";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
Database.use(db);

// The session and rate limit tables must exist before the prune tasks run.
await new Migrator(db).migrate(migrations);

const args = process.argv.slice(2);
const cronArg = args.find((arg) => arg.startsWith("--cron="));
const cron = cronArg ? cronArg.slice("--cron=".length) : "*";

const scheduler = createScheduler(defaultTasks(), {
  lockTtlSeconds: loadConfig().schedulerLockTtlSeconds,
});
const planned = scheduler.forCron(cron);

console.log(`DB: ${dbFile} (${db.name})`);
console.log(`Cron: ${cron} (${planned.length} tasks)\n`);

if (planned.length === 0) {
  console.log(
    `No task for cron "${cron}". Available: ${scheduler
      .tasks()
      .map((task) => task.cron)
      .join(", ")}`,
  );
} else {
  const run = await scheduler.run(cron);

  for (const result of run.results) {
    const status = result.ok ? "✓" : "✗";
    console.log(`${status} ${result.task} (${result.durationMs}ms)${result.error ? `: ${result.error}` : ""}`);
  }

  console.log(`\n${run.results.length - run.failed} succeeded, ${run.failed} failed (${run.durationMs}ms)`);
  if (run.failed > 0) process.exitCode = 1;
}

db.close();
