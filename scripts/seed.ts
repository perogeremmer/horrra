/**
 * Seed data contoh.
 *   bun run seed
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Database } from "../app/Database/Database";
import { Migrator } from "../app/Database/Migrator";
import { migrations } from "../database/migrations";
import { User, type UserRow } from "../app/Models/User";
import { Post } from "../app/Models/Post";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") {
  await mkdir(dirname(dbFile), { recursive: true });
}

const db = new BunSqliteDriver(dbFile);
Database.use(db);
await new Migrator(db).migrate(migrations);

const seedUsers = [
  { name: "Budi Santoso", email: "budi@example.com", role: "admin" },
  { name: "Siti Aminah", email: "siti@example.com", role: "user" },
  { name: "Andi Wijaya", email: "andi@example.com", role: "user" },
];

const users: UserRow[] = [];

for (const seed of seedUsers) {
  const existing = await User.findByEmail(seed.email);
  if (existing) {
    users.push(existing);
    console.log(`· skip ${seed.email} (sudah ada)`);
    continue;
  }
  const created = await User.create<UserRow>(seed);
  users.push(created);
  console.log(`✓ user ${created.email}`);
}

const postSeeds = [
  { title: "Hello Hono + Bun", body: "Contoh post pertama.", published: true },
  { title: "Deploy ke Cloudflare Workers", body: "D1 + Queues + Eta.", published: true },
  { title: "Draft", body: "Belum dipublish.", published: false },
];

for (let index = 0; index < postSeeds.length; index += 1) {
  const author = users[index % users.length];
  if (!author) continue;
  const post = await Post.create({ ...postSeeds[index], user_id: author.id });
  console.log(`✓ post "${post.title}" oleh ${author.email}`);
}

console.log(`\nSelesai. Total: ${await User.count()} user, ${await Post.count()} post.`);
db.close();
