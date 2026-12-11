import { Seeder } from "./Seeder";
import { UserSeeder } from "./UserSeeder";
import { PostSeeder } from "./PostSeeder";

/** Seeder utama — analog `DatabaseSeeder` di Laravel. */
export class DatabaseSeeder extends Seeder {
  readonly name = "DatabaseSeeder";

  async run(): Promise<void> {
    await new UserSeeder().run();
    await new PostSeeder().run();
  }
}
