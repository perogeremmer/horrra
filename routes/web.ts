import type { AppContainer } from "@horrra/core/Container";
import type { AppHono } from "@horrra/core/Http/context";
import { createRouter } from "@horrra/core/Http/Router";
import { HomeController } from "../app/Http/Controllers/HomeController";
import { UserController } from "../app/Http/Controllers/UserController";
import { WebAuthController } from "../app/Http/Controllers/WebAuthController";
import { authenticateWeb } from "@horrra/core/Http/Middleware/webAuth";

/**
 * Web routes (HTML / Eta templates).
 * Add new routes here: the analog of routes/web.php.
 * Route names are used by `route("users.index")` and `route:list`.
 */
export function registerWebRoutes(app: AppHono, container: AppContainer): void {
  const router = createRouter(app);
  const home = new HomeController(container);
  const users = new UserController(container);
  const auth = new WebAuthController(container);
  const requireLogin = authenticateWeb(container);

  router.get("home", "/", home.index);
  router.get("users.index", "/users", users.webIndex);

  // Browser auth: session cookie, no JWT. The API keeps /api/auth/*.
  router.get("login.show", "/login", auth.showLogin);
  router.post("login.store", "/login", auth.login);
  router.post("logout", "/logout", auth.logout);
  router.get("dashboard", "/dashboard", requireLogin, auth.dashboard);
}
