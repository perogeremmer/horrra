import { Seeder } from "./Seeder";
import { UserSeeder } from "./UserSeeder";
import { PostSeeder } from "./PostSeeder";

/** Main seeder: the `DatabaseSeeder` equivalent in Laravel. */
export class DatabaseSeeder extends Seeder {
  readonly name = "DatabaseSeeder";

  async run(): Promise<void> {
    await new UserSeeder().run();
    await new PostSeeder().run();
  }
}
