/**
 * Migration CLI (local SQLite).
 *
 *   bun run migrate                    # apply what is pending (new batch)
 *   bun run migrate:status             # status + batch list
 *   bun run migrate:rollback           # roll back the whole last batch
 *   bun run migrate:rollback --step=2  # roll back the last 2 migrations
 *   bun run migrate:refresh            # roll back everything + migrate again
 *   bun run migrate:reset              # roll back everything (no migrate)
 *   bun run db:fresh                   # alias for migrate:refresh
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../database/migrations";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
Database.use(db);

const migrator = new Migrator(db);
const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => !arg.startsWith("--step=")));
const stepArg = args.find((arg) => arg.startsWith("--step="));
const step = stepArg ? Number(stepArg.slice("--step=".length)) : undefined;

console.log(`DB: ${dbFile} (${db.name})\n`);

if (flags.has("--status")) {
  const status = await migrator.status(migrations);

  console.log(`Applied (${status.applied.length}):`);
  if (status.batches.length === 0) {
    console.log("  -");
  } else {
    for (const batch of status.batches) {
      console.log(`  batch ${batch.batch}:`);
      for (const name of batch.migrations) console.log(`    ✓ ${name}`);
    }
  }

  console.log(`\nPending (${status.pending.length}):`);
  if (status.pending.length === 0) {
    console.log("  -");
  } else {
    for (const name of status.pending) console.log(`  · ${name}`);
  }
} else if (flags.has("--rollback")) {
  if (step !== undefined && (!Number.isInteger(step) || step <= 0)) {
    console.error("--step must be an integer > 0");
    process.exit(1);
  }
  const rolled = await migrator.rollback(migrations, step ? { step } : {});
  console.log(
    rolled.length
      ? `✓ rolled back ${rolled.length} migrations: ${rolled.join(", ")}`
      : "No migrations to roll back",
  );
} else if (flags.has("--reset")) {
  const rolled = await migrator.reset(migrations);
  console.log(rolled.length ? `✓ reset: ${rolled.length} migrations rolled back` : "No migrations");
} else if (flags.has("--refresh") || flags.has("--fresh")) {
  const applied = await migrator.refresh(migrations);
  console.log(`✓ refresh done, ${applied.length} migrations applied`);
} else {
  const applied = await migrator.migrate(migrations);
  console.log(
    applied.length
      ? `✓ batch ${await migrator.lastBatch()}: ${applied.join(", ")}`
      : "✓ already up-to-date",
  );
}

db.close();
