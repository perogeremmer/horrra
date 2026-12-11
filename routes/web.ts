import type { AppContainer } from "../app/Container";
import type { AppHono } from "../app/Http/context";
import { createRouter } from "../app/Http/Router";
import { HomeController } from "../app/Http/Controllers/HomeController";
import { UserController } from "../app/Http/Controllers/UserController";

/**
 * Web routes (HTML / Eta templates).
 * Add new routes here: the analog of routes/web.php.
 * Route names are used by `route("users.index")` and `route:list`.
 */
export function registerWebRoutes(app: AppHono, container: AppContainer): void {
  const router = createRouter(app);
  const home = new HomeController(container);
  const users = new UserController(container);

  router.get("home", "/", home.index);
  router.get("users.index", "/users", users.webIndex);
}
