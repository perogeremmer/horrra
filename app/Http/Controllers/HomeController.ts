import { Controller } from "./Controller";
import { Cache } from "@horrra/core/Cache/Cache";
import { csrfToken } from "@horrra/core/Http/Csrf";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../../../database/migrations";
import { User } from "../../Models/User";
import { Post } from "../../Models/Post";
import type { AppContext } from "@horrra/core/Http/context";

const FEATURES = [
  "Separate routing: routes/web.ts & routes/api.ts",
  "Global middleware: request id, logger, CORS, auth, error handler, 404",
  "SQLite database (bun:sqlite locally, D1 on Cloudflare) + migrator",
  "Lightweight ActiveRecord models (User, Post) and raw queries",
  "Worker queue: in-memory on Bun, Cloudflare Queues in production",
  "Eta templates (Blade-like) with layouts & partials",
  "HTTP unit tests via app.request() without running a server",
];

export class HomeController extends Controller {
  index = async (c: AppContext) => {
    // Cache usage example: the home page counters are fresh enough for 30 seconds.
    const stats = await Cache.remember("home.stats", 30, async () => {
      const [users, posts, applied] = await Promise.all([
        User.count(),
        Post.count(),
        new Migrator(this.container.db).applied(),
      ]);

      return { users, posts, migrations: applied.length };
    });

    return c.html(
      this.render("home.eta", {
        title: "Home",
        requestId: c.get("requestId"),
        csrfToken: csrfToken(c),
        stats: {
          users: stats.users,
          posts: stats.posts,
          migrations: stats.migrations,
          migrationList: migrations.map((migration) => migration.name),
          driver: Database.driver.name,
        },
        features: FEATURES,
      }),
    );
  };
}
