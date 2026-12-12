import { Seeder } from "./Seeder";
import { UserSeeder } from "./UserSeeder";
// @demo:start
import { PostSeeder } from "./PostSeeder";
// @demo:end

/** Main seeder: the `DatabaseSeeder` equivalent in Laravel. */
export class DatabaseSeeder extends Seeder {
  readonly name = "DatabaseSeeder";

  async run(): Promise<void> {
    await new UserSeeder().run();
    // @demo:start
    await new PostSeeder().run();
    // @demo:end
  }
}
