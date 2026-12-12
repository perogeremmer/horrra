/**
 * Manage failed jobs (the equivalent of `php artisan queue:failed` and friends).
 *
 *   bun run queue:failed                 # list failed jobs
 *   bun run queue:retry --id=3           # try one job again
 *   bun run queue:retry --all            # try all of them
 *   bun run queue:forget --id=3          # delete one row
 *   bun run queue:flush                  # delete every row
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../database/migrations";
import { failedJobs } from "@horrra/core/Queue/FailedJobs";
import { createMailDriver } from "@horrra/core/Mail/factory";
import { Mail } from "@horrra/core/Mail/Mail";
import { loadConfig } from "@horrra/core/Support/config";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") await mkdir(dirname(dbFile), { recursive: true });

const db = new BunSqliteDriver(dbFile);
Database.use(db);
await new Migrator(db).migrate(migrations);

// Jobs that use Mail (the welcome email, for example) need an active driver.
const config = loadConfig();
Mail.use(createMailDriver(config));

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const valueOf = (flag: string) => args.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);

function requireId(): number {
  const raw = valueOf("--id");
  const id = Number(raw);

  if (!raw || !Number.isInteger(id) || id <= 0) {
    console.error("--id is required and must be a number, example: --id=3");
    db.close();
    process.exit(1);
  }

  return id;
}

if (has("--flush")) {
  const removed = await failedJobs.flush();
  console.log(`✓ ${removed} failed jobs deleted`);
} else if (has("--forget")) {
  const removed = await failedJobs.forget(requireId());
  console.log(removed ? "✓ failed job deleted" : "· failed job not found");
} else if (has("--retry")) {
  if (has("--all")) {
    const result = await failedJobs.retryAll();
    console.log(`✓ ${result.retried} jobs succeeded, ${result.stillFailing} still failing`);
    if (result.stillFailing > 0) process.exitCode = 1;
  } else {
    const id = requireId();
    const ok = await failedJobs.retry(id);
    console.log(ok ? `✓ job ${id} ran again successfully` : `✗ job ${id} still failing`);
    if (!ok) process.exitCode = 1;
  }
} else {
  const rows = await failedJobs.list();

  if (rows.length === 0) {
    console.log("No failed jobs.");
  } else {
    console.log("ID    ATTEMPTS  FAILED AT             JOB");
    console.log("----  --------  --------------------  ------------------------------");

    for (const row of rows) {
      console.log(
        `${String(row.id).padEnd(4)}  ${String(row.attempts).padEnd(8)}  ${row.failed_at.padEnd(20)}  ${row.job}`,
      );
      console.log(`      ${row.error.split("\n")[0]?.slice(0, 100)}`);
    }

    console.log(`\n${rows.length} failed jobs. Try again: bun run queue:retry --id=<id>`);
  }
}

db.close();
