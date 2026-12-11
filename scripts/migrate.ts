/**
 * CLI migration (lokal SQLite).
 *
 *   bun run migrate              # apply yang pending
 *   bun run migrate:status       # lihat status
 *   bun run migrate:rollback     # rollback 1 migration terakhir
 *   bun run db:fresh             # rollback semua + migrate ulang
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
const flags = new Set(process.argv.slice(2));

console.log(`DB: ${dbFile} (${db.name})\n`);

if (flags.has("--status")) {
  const { applied, pending } = await migrator.status(migrations);
  console.log(`Applied (${applied.length}):`);
  applied.length === 0 ? console.log("  -") : applied.forEach((name) => console.log(`  ✓ ${name}`));
  console.log(`\nPending (${pending.length}):`);
  pending.length === 0 ? console.log("  -") : pending.forEach((name) => console.log(`  · ${name}`));
} else if (flags.has("--rollback")) {
  const rolled = await migrator.rollback(migrations, 1);
  console.log(rolled.length ? `✓ rollback: ${rolled.join(", ")}` : "Tidak ada migration untuk di-rollback");
} else if (flags.has("--fresh")) {
  const applied = await migrator.fresh(migrations);
  console.log(`✓ fresh selesai, ${applied.length} migration dijalankan`);
} else {
  const applied = await migrator.migrate(migrations);
  console.log(
    applied.length ? `✓ migration dijalankan: ${applied.join(", ")}` : "✓ sudah up-to-date",
  );
}

db.close();
