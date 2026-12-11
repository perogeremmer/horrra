import type { AppContainer } from "../app/Container";
import type { AppHono } from "../app/Http/context";
import { HealthController } from "../app/Http/Controllers/HealthController";
import { JobController } from "../app/Http/Controllers/JobController";
import { PostController } from "../app/Http/Controllers/PostController";
import { UserController } from "../app/Http/Controllers/UserController";
import { authenticate } from "../app/Http/Middleware/auth";

/**
 * Route API (JSON) — analog routes/api.php.
 *
 * Prefix di bawah ini dilindungi middleware auth token.
 * Sengaja memakai `app.use(prefix, auth)` per-prefix (bukan sub-app
 * `app.route("/api", ...)`) supaya route /api yang tidak dikenal tetap
 * menghasilkan 404, bukan 401.
 */
const PROTECTED_PREFIXES = [
  "/api/users",
  "/api/users/*",
  "/api/posts",
  "/api/posts/*",
  "/api/raw/*",
  "/api/jobs",
  "/api/jobs/*",
];

export function registerApiRoutes(app: AppHono, container: AppContainer): void {
  const health = new HealthController(container);
  const users = new UserController(container);
  const posts = new PostController(container);
  const jobs = new JobController(container);

  // Publik
  app.get("/api", (c) => c.json({ name: container.config.name, status: "ok" }));
  app.get("/api/health", health.index);

  // Terlindungi
  const auth = authenticate(container.config);
  for (const prefix of PROTECTED_PREFIXES) {
    app.use(prefix, auth);
  }

  app.get("/api/users", users.apiIndex);
  app.get("/api/users/:id", users.show);
  app.get("/api/users/:id/posts", users.posts);
  app.post("/api/users", users.store);
  app.delete("/api/users/:id", users.destroy);
  app.get("/api/raw/users", users.raw);

  app.get("/api/posts", posts.index);
  app.get("/api/posts/:id", posts.show);
  app.post("/api/posts", posts.store);

  app.get("/api/jobs", jobs.index);
  app.post("/api/jobs/welcome-email", jobs.dispatchWelcomeEmail);
}
