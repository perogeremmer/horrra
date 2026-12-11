// AUTO-GENERATED oleh scripts/build-seeders.ts — JANGAN diedit manual.
// Tambahkan file seeder baru, lalu jalankan `bun run build:seeders`.

import { Seeder } from "./Seeder";
import { DatabaseSeeder } from "./DatabaseSeeder";
import { PostSeeder } from "./PostSeeder";
import { UserSeeder } from "./UserSeeder";

export { DatabaseSeeder, PostSeeder, UserSeeder, Seeder };

/** Registry seeder: `bun run seed --class=UserSeeder`. */
export const seeders: Record<string, Seeder> = {
  DatabaseSeeder: new DatabaseSeeder(),
  PostSeeder: new PostSeeder(),
  UserSeeder: new UserSeeder(),
};

export function resolveSeeder(name: string): Seeder {
  const seeder = seeders[name];
  if (!seeder) {
    throw new Error(
      `Seeder "${name}" tidak ditemukan. Tersedia: ${Object.keys(seeders).join(", ")}`,
    );
  }
  return seeder;
}
