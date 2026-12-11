import { Seeder } from "./Seeder";
import { hashPassword } from "../../app/Support/hash";
import { User, type UserRow } from "../../app/Models/User";

/** Demo password for every user created by the seeder. */
export const DEMO_PASSWORD = "password";

export class UserSeeder extends Seeder {
  readonly name = "UserSeeder";

  readonly users = [
    { name: "Budi Santoso", email: "budi@example.com", role: "admin" },
    { name: "Siti Aminah", email: "siti@example.com", role: "user" },
    { name: "Andi Wijaya", email: "andi@example.com", role: "user" },
  ];

  async run(): Promise<void> {
    for (const seed of this.users) {
      const existing = await User.findByEmail(seed.email);
      if (existing) {
        console.log(`· skip ${seed.email} (exists)`);
        continue;
      }
      const created = await User.create<UserRow>({
        ...seed,
        password_hash: await hashPassword(DEMO_PASSWORD),
      });
      console.log(`✓ user ${created.email} (password: ${DEMO_PASSWORD})`);
    }
  }
}
