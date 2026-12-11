/**
 * CLI migration (lokal SQLite).
 *
 *   bun run migrate                    # apply yang pending (batch baru)
 *   bun run migrate:status             # status + daftar batch
 *   bun run migrate:rollback           # rollback seluruh batch terakhir
 *   bun run migrate:rollback --step=2  # rollback 2 migration terakhir
 *   bun run migrate:refresh            # rollback semua + migrate ulang
 *   bun run migrate:reset              # rollback semua (tanpa migrate)
 *   bun run db:fresh                   # alias migrate:refresh
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Database } from "../app/Database/Database";
import { Migrator } from "../app/Database/Migrator";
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
    console.error("--step harus bilangan bulat > 0");
    process.exit(1);
  }
  const rolled = await migrator.rollback(migrations, step ? { step } : {});
  console.log(
    rolled.length
      ? `✓ rollback ${rolled.length} migration: ${rolled.join(", ")}`
      : "Tidak ada migration untuk di-rollback",
  );
} else if (flags.has("--reset")) {
  const rolled = await migrator.reset(migrations);
  console.log(rolled.length ? `✓ reset: ${rolled.length} migration di-rollback` : "Tidak ada migration");
} else if (flags.has("--refresh") || flags.has("--fresh")) {
  const applied = await migrator.refresh(migrations);
  console.log(`✓ refresh selesai, ${applied.length} migration dijalankan`);
} else {
  const applied = await migrator.migrate(migrations);
  console.log(
    applied.length
      ? `✓ batch ${await migrator.lastBatch()}: ${applied.join(", ")}`
      : "✓ sudah up-to-date",
  );
}

db.close();
