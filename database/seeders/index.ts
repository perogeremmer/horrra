import { DatabaseSeeder } from "./DatabaseSeeder";
import { PostSeeder } from "./PostSeeder";
import { UserSeeder } from "./UserSeeder";
import type { Seeder } from "./Seeder";

export { DatabaseSeeder, PostSeeder, UserSeeder, Seeder };

/** Registry seeder: `bun run seed --class=UserSeeder`. */
export const seeders: Record<string, Seeder> = {
  DatabaseSeeder: new DatabaseSeeder(),
  UserSeeder: new UserSeeder(),
  PostSeeder: new PostSeeder(),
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
