import type { AppContainer } from "../app/Container";
import type { AppHono } from "../app/Http/context";
import { HomeController } from "../app/Http/Controllers/HomeController";
import { UserController } from "../app/Http/Controllers/UserController";

/**
 * Route web (HTML / template Eta).
 * Tambah route baru di sini — analog routes/web.php.
 */
export function registerWebRoutes(app: AppHono, container: AppContainer): void {
  const home = new HomeController(container);
  const users = new UserController(container);

  app.get("/", home.index);
  app.get("/users", users.webIndex);
}
