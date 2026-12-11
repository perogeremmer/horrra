/**
 * Seed data contoh.
 *
 *   bun run seed                        # DatabaseSeeder
 *   bun run seed --class=UserSeeder     # seeder tertentu
 *   bun run seed --class=PostSeeder
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Database } from "../app/Database/Database";
import { Migrator } from "../app/Database/Migrator";
import { migrations } from "../database/migrations";
import { Post } from "../app/Models/Post";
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
    `Seeder "${seederName}" tidak ditemukan. Tersedia: ${Object.keys(seeders).join(", ")}`,
  );
  db.close();
  process.exit(1);
}

console.log(`\nSeeding ${seeder.name}...`);
const started = performance.now();
await seeder.run();
const duration = (performance.now() - started).toFixed(0);

console.log(
  `\n✓ selesai dalam ${duration}ms — ${await User.count()} user, ${await Post.count()} post.`,
);
console.log(`Seeder tersedia: ${Object.keys(seeders).join(", ")}`);

db.close();
