import { Seeder } from "./Seeder";
import { User, type UserRow } from "../../app/Models/User";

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
      const created = await User.create<UserRow>(seed);
      console.log(`✓ user ${created.email}`);
    }
  }
}
