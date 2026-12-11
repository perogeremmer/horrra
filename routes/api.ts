import type { AppContainer } from "../app/Container";
import type { AppHono } from "../app/Http/context";
import { createRouter } from "../app/Http/Router";
import { AuthController } from "../app/Http/Controllers/AuthController";
import { NotificationController } from "../app/Http/Controllers/NotificationController";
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
  const router = createRouter(app);
  const authController = new AuthController(container);
  const uploads = new UploadController(container);
  const notifications = new NotificationController(container);
  const users = new UserController(container);
  const posts = new PostController(container);
  const jobs = new JobController(container);

  // Publik
  router.get("api.index", "/api", (c) => c.json({ name: container.config.name, status: "ok" }));
  router.get("api.health", "/api/health", health.index);

  // Auth JWT (publik untuk register/login), dibatasi per IP.
  const authLimit = rateLimit(container, { scope: "auth" });
  router.post("api.auth.register", "/api/auth/register", authLimit, authController.register);
  router.post("api.auth.login", "/api/auth/login", authLimit, authController.login);

  const jwt = authenticateJwt(container.config);
  router.get("api.auth.me", "/api/auth/me", jwt, authController.me);
  router.post("api.auth.logout", "/api/auth/logout", jwt, authController.logout);

  // Auth berbasis session (cookie), untuk halaman web yang tidak membawa token.
  router.get("api.auth.session", "/api/auth/session", authenticateSession(container), authController.me);

  // Upload file (image + PDF), JWT, dibatasi per user.
  const uploadLimit = rateLimit(container, { scope: "uploads", key: userOrIpKey });
  router.post("api.uploads.store", "/api/uploads", jwt, uploadLimit, uploads.store);
  router.get("api.uploads.index", "/api/uploads", jwt, uploads.index);
  router.get("api.uploads.show", "/api/uploads/:id", jwt, uploads.show);
  router.delete("api.uploads.destroy", "/api/uploads/:id", jwt, uploads.destroy);

  // Notifikasi (channel database) milik user yang login.
  router.get("api.notifications.index", "/api/notifications", jwt, notifications.index);
  router.post(
    "api.notifications.read",
    "/api/notifications/:id/read",
    jwt,
    notifications.markAsRead,
  );

  // Terlindungi
  const auth = authenticate(container.config);
  for (const prefix of PROTECTED_PREFIXES) {
    app.use(prefix, auth);
  }

  router.get("api.users.index", "/api/users", users.apiIndex);
  router.get("api.users.show", "/api/users/:id", users.show);
  router.get("api.users.posts", "/api/users/:id/posts", users.posts);
  router.post("api.users.store", "/api/users", users.store);
  router.delete("api.users.destroy", "/api/users/:id", users.destroy);
  router.get("api.users.raw", "/api/raw/users", users.raw);

  router.get("api.posts.index", "/api/posts", posts.index);
  router.get("api.posts.show", "/api/posts/:id", posts.show);
  router.post("api.posts.store", "/api/posts", posts.store);

  router.get("api.jobs.index", "/api/jobs", jobs.index);
  router.post("api.jobs.welcomeEmail", "/api/jobs/welcome-email", jobs.dispatchWelcomeEmail);
}
