/**
 * Verify that database/schema.ts matches the real database.
 *
 *   bun run schema:check            # migrate a throwaway DB, then compare
 *   bun run schema:check --json     # machine readable, for CI or scripts
 *
 * Exits 1 when a table or column drifts, so a migration that adds a column
 * without updating the types (or the other way around) fails in CI.
 */
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Migrator } from "../app/Database/Migrator";
import { checkSchema, formatMismatches } from "../app/Database/SchemaCheck";
import { migrations } from "../database/migrations";

const json = process.argv.slice(2).includes("--json");
const db = new BunSqliteDriver(":memory:");

try {
  await new Migrator(db).migrate(migrations);
  const mismatches = await checkSchema(db);

  if (json) {
    console.log(JSON.stringify({ ok: mismatches.length === 0, mismatches }, null, 2));
  } else if (mismatches.length === 0) {
    console.log("✓ database/schema.ts matches the migrations");
  } else {
    console.error("✗ schema drift detected:");
    console.error(formatMismatches(mismatches));
    console.error("\nUpdate database/schema.ts, or add a migration for the new columns.");
  }

  if (mismatches.length > 0) process.exitCode = 1;
} finally {
  db.close();
}
