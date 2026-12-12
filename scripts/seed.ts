/**
 * Seed example data.
 *
 *   bun run seed                        # DatabaseSeeder
 *   bun run seed --class=UserSeeder     # one specific seeder
 *   bun run seed --class=PostSeeder
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../database/migrations";
// @demo:start
import { Post } from "../app/Models/Post";
// @demo:end
import { User } from "../app/Models/User";
import { seeders } from "../database/seeders";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
Database.use(db);

const migrator = new Migrator(db);
const applied = await migrator.migrate(migrations);
if (applied.length > 0) {
  console.log(`✓ migration: ${applied.join(", ")}`);
}

const classArg = process.argv.slice(2).find((arg) => arg.startsWith("--class="));
const seederName = classArg ? classArg.slice("--class=".length) : "DatabaseSeeder";

const seeder = seeders[seederName];
if (!seeder) {
  console.error(
    `Seeder "${seederName}" not found. Available: ${Object.keys(seeders).join(", ")}`,
  );
  db.close();
  process.exit(1);
}

console.log(`\nSeeding ${seeder.name}...`);
const started = performance.now();
await seeder.run();
const duration = (performance.now() - started).toFixed(0);

const counts = [`${await User.count()} users`];
// @demo:start
counts.push(`${await Post.count()} posts`);
// @demo:end

console.log(`\n✓ done in ${duration}ms, ${counts.join(", ")}.`);
console.log(`Available seeders: ${Object.keys(seeders).join(", ")}`);

db.close();
