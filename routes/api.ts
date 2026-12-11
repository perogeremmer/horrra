import type { AppContainer } from "../app/Container";
import type { AppHono } from "../app/Http/context";
import { AuthController } from "../app/Http/Controllers/AuthController";
import { UploadController } from "../app/Http/Controllers/UploadController";
import { HealthController } from "../app/Http/Controllers/HealthController";
import { JobController } from "../app/Http/Controllers/JobController";
import { PostController } from "../app/Http/Controllers/PostController";
import { UserController } from "../app/Http/Controllers/UserController";
import { authenticate } from "../app/Http/Middleware/auth";
import { authenticateJwt } from "../app/Http/Middleware/jwtAuth";
import { authenticateSession } from "../app/Http/Middleware/sessionAuth";
import { rateLimit, userOrIpKey } from "../app/Http/Middleware/rateLimit";

/**
 * Route API (JSON): analog routes/api.php.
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
  const authController = new AuthController(container);
  const uploads = new UploadController(container);
  const users = new UserController(container);
  const posts = new PostController(container);
  const jobs = new JobController(container);

  // Publik
  app.get("/api", (c) => c.json({ name: container.config.name, status: "ok" }));
  app.get("/api/health", health.index);

  // Auth JWT (publik untuk register/login), dibatasi per IP.
  const authLimit = rateLimit(container, { scope: "auth" });
  app.post("/api/auth/register", authLimit, authController.register);
  app.post("/api/auth/login", authLimit, authController.login);

  const jwt = authenticateJwt(container.config);
  app.get("/api/auth/me", jwt, authController.me);
  app.post("/api/auth/logout", jwt, authController.logout);

  // Auth berbasis session (cookie), untuk halaman web yang tidak membawa token.
  app.get("/api/auth/session", authenticateSession(container), authController.me);

  // Upload file (image + PDF), JWT, dibatasi per user.
  const uploadLimit = rateLimit(container, { scope: "uploads", key: userOrIpKey });
  app.post("/api/uploads", jwt, uploadLimit, uploads.store);
  app.get("/api/uploads", jwt, uploads.index);
  app.get("/api/uploads/:id", jwt, uploads.show);
  app.delete("/api/uploads/:id", jwt, uploads.destroy);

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
