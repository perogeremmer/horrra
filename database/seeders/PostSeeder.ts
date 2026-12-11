import { Seeder } from "./Seeder";
import { User, type UserRow } from "../../app/Models/User";
import { Post } from "../../app/Models/Post";
import { Database } from "../../app/Database/Database";

export class PostSeeder extends Seeder {
  readonly name = "PostSeeder";

  readonly posts = [
    { title: "Hello Hono + Bun", body: "The first example post.", published: true },
    { title: "Deploying to Cloudflare Workers", body: "D1 + Queues + Eta.", published: true },
    { title: "Draft", body: "Not published yet.", published: false },
  ];

  async run(): Promise<void> {
    const users = await User.all<UserRow>();
    if (users.length === 0) {
      console.log("· skip PostSeeder (no users yet; run UserSeeder first)");
      return;
    }

    for (const [index, seed] of this.posts.entries()) {
      const existing = await Database.first("SELECT id FROM posts WHERE title = ? LIMIT 1", [
        seed.title,
      ]);
      if (existing) {
        console.log(`· skip post "${seed.title}" (exists)`);
        continue;
      }

      const author = users[index % users.length];
      if (!author) continue;

      const created = await Post.create({ ...seed, user_id: author.id });
      console.log(`✓ post "${created.title}" by ${author.email}`);
    }
  }
}
