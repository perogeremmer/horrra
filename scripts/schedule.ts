/**
 * Jalankan tugas terjadwal dari CLI (Bun).
 *
 *   bun run schedule                          # semua tugas sekali
 *   bun run schedule --cron="0 * * * *"       # tugas untuk cron tertentu
 *
 * Di Cloudflare, tugas ini otomatis jalan lewat handler `scheduled()`
 * berdasarkan `[triggers] crons` di wrangler.toml.
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Database } from "../app/Database/Database";
import { Migrator } from "../app/Database/Migrator";
import { migrations } from "../database/migrations";
import { createScheduler } from "../app/Scheduler/tasks";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
Database.use(db);

// Tabel session dan rate limit harus ada sebelum tugas prune dijalankan.
await new Migrator(db).migrate(migrations);

const args = process.argv.slice(2);
const cronArg = args.find((arg) => arg.startsWith("--cron="));
const cron = cronArg ? cronArg.slice("--cron=".length) : "*";

const scheduler = createScheduler();
const planned = scheduler.forCron(cron);

console.log(`DB: ${dbFile} (${db.name})`);
console.log(`Cron: ${cron} (${planned.length} tugas)\n`);

if (planned.length === 0) {
  console.log(
    `Tidak ada tugas untuk cron "${cron}". Tersedia: ${scheduler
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

  console.log(`\n${run.results.length - run.failed} sukses, ${run.failed} gagal (${run.durationMs}ms)`);
  if (run.failed > 0) process.exitCode = 1;
}

db.close();
