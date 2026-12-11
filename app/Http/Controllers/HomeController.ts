import { Controller } from "./Controller";
import { Cache } from "../../Cache/Cache";
import { csrfToken } from "../Csrf";
import { Database } from "../../Database/Database";
import { Migrator } from "../../Database/Migrator";
import { migrations } from "../../../database/migrations";
import { User } from "../../Models/User";
import { Post } from "../../Models/Post";
import type { AppContext } from "../context";

const FEATURES = [
  "Routing terpisah: routes/web.ts & routes/api.ts",
  "Middleware global: request id, logger, CORS, auth, error handler, 404",
  "Database SQLite (bun:sqlite lokal, D1 di Cloudflare) + migrator",
  "Model ActiveRecord ringan (User, Post) dan raw query",
  "Worker queue: in-memory di Bun, Cloudflare Queues di production",
  "Template Eta (Blade-like) dengan layout & partials",
  "Unit test HTTP via app.request() tanpa menjalankan server",
];

export class HomeController extends Controller {
  index = async (c: AppContext) => {
    // Contoh pemakaian cache: hitungan halaman depan cukup segar 30 detik.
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
