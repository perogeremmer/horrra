import type { AppContainer } from "@horrra/core/Container";
import type { AppHono } from "@horrra/core/Http/context";
import { createRouter } from "@horrra/core/Http/Router";
import { AuthController } from "../app/Http/Controllers/AuthController";
import { HealthController } from "../app/Http/Controllers/HealthController";
// @demo:start
import { NotificationController } from "../app/Http/Controllers/NotificationController";
import { UploadController } from "../app/Http/Controllers/UploadController";
import { JobController } from "../app/Http/Controllers/JobController";
import { PostController } from "../app/Http/Controllers/PostController";
import { UserController } from "../app/Http/Controllers/UserController";
// @demo:end
import { authenticate } from "@horrra/core/Http/Middleware/auth";
import { authenticateJwt } from "@horrra/core/Http/Middleware/jwtAuth";
import { authenticateSession } from "@horrra/core/Http/Middleware/sessionAuth";
import { rateLimit, userOrIpKey } from "@horrra/core/Http/Middleware/rateLimit";

/**
 * API routes (JSON): the analog of routes/api.php.
 *
 * The prefixes below are protected by the auth token middleware.
 * This deliberately uses `app.use(prefix, auth)` per prefix (instead of a
 * sub-app `app.route("/api", ...)`) so that an unknown /api route still
 * returns 404, not 401.
 */
const PROTECTED_PREFIXES = [
  // @demo:start
  "/api/users",
  "/api/users/*",
  "/api/posts",
  "/api/posts/*",
  "/api/raw/*",
  "/api/jobs",
  "/api/jobs/*",
  // @demo:end
];

export function registerApiRoutes(app: AppHono, container: AppContainer): void {
  const health = new HealthController(container);
  const router = createRouter(app);
  const authController = new AuthController(container);
  // @demo:start
  const uploads = new UploadController(container);
  const notifications = new NotificationController(container);
  const users = new UserController(container);
  const posts = new PostController(container);
  const jobs = new JobController(container);
  // @demo:end

  // Public
  router.get("api.index", "/api", (c) => c.json({ name: container.config.name, status: "ok" }));
  router.get("api.health", "/api/health", health.index);
  router.get("api.health.live", "/api/health/live", health.live);
  router.get("api.health.ready", "/api/health/ready", health.ready);

  // JWT auth (public for register/login), limited per IP.
  const authLimit = rateLimit(container, {
    scope: "auth",
    max: container.config.rateLimitAuth,
  });
  const refreshLimit = rateLimit(container, {
    scope: "refresh",
    max: container.config.rateLimitRefresh,
  });

  router.post("api.auth.register", "/api/auth/register", authLimit, authController.register);
  router.post("api.auth.login", "/api/auth/login", authLimit, authController.login);
  router.post("api.auth.refresh", "/api/auth/refresh", refreshLimit, authController.refresh);

  const jwt = authenticateJwt(container.config);
  router.get("api.auth.me", "/api/auth/me", jwt, authController.me);
  router.post("api.auth.logout", "/api/auth/logout", jwt, authController.logout);
  router.post(
    "api.auth.logoutOthers",
    "/api/auth/sessions/logout-others",
    jwt,
    authController.logoutOthers,
  );

  // Session based auth (cookie), for web pages that do not carry a token.
  router.get("api.auth.session", "/api/auth/session", authenticateSession(container), authController.me);

  // @demo:start
  // File uploads (image + PDF), JWT, limited per user.
  const uploadLimit = rateLimit(container, {
    scope: "uploads",
    key: userOrIpKey,
    max: container.config.rateLimitUpload,
  });
  router.post("api.uploads.store", "/api/uploads", jwt, uploadLimit, uploads.store);
  router.get("api.uploads.index", "/api/uploads", jwt, uploads.index);
  router.get("api.uploads.show", "/api/uploads/:id", jwt, uploads.show);
  router.delete("api.uploads.destroy", "/api/uploads/:id", jwt, uploads.destroy);

  // Notifications (database channel) owned by the logged in user.
  router.get("api.notifications.index", "/api/notifications", jwt, notifications.index);
  router.post(
    "api.notifications.read",
    "/api/notifications/:id/read",
    jwt,
    notifications.markAsRead,
  );

  // Protected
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
  // @demo:end
}
