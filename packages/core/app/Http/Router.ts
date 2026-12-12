import type { Handler, MiddlewareHandler } from "hono";
import type { AppEnv, AppHono } from "./context";

export type RouteHandler = MiddlewareHandler<AppEnv> | Handler<AppEnv>;

export interface NamedRoute {
  name: string;
  method: string;
  path: string;
}

/**
 * Route name registry: the analog of `Route::name()` in Laravel.
 *
 * Names are used to build URLs (`route("users.show", { id: 5 })`) and by
 * `route:list`. Paths are still written in `routes/*.ts`, so this registry
 * only maps a name to a path that is actually registered.
 */
export class RouteRegistry {
  readonly #routes = new Map<string, NamedRoute>();

  register(name: string, method: string, path: string): this {
    if (!name.trim()) throw new Error("Route name is required");

    const normalizedMethod = method.toUpperCase();
    const existing = this.#routes.get(name);

    if (existing) {
      // A second app in the same process (a test) may register the same
      // route; a name that clashes with another path still errors.
      if (existing.method === normalizedMethod && existing.path === path) return this;

      throw new Error(
        `Route name "${name}" is already used for ${existing.method} ${existing.path}`,
      );
    }

    this.#routes.set(name, { name, method: normalizedMethod, path });
    return this;
  }

  all(): NamedRoute[] {
    return [...this.#routes.values()];
  }

  find(name: string): NamedRoute | undefined {
    return this.#routes.get(name);
  }

  has(name: string): boolean {
    return this.#routes.has(name);
  }

  clear(): void {
    this.#routes.clear();
  }

  /** Replace `:param` with the value from `params`; the rest is encoded. */
  url(name: string, params: Record<string, string | number> = {}): string {
    const record = this.#routes.get(name);

    if (!record) {
      const available = this.all()
        .map((item) => item.name)
        .join(", ");
      throw new Error(`Route "${name}" is not registered. Available: ${available || "-"}`);
    }

    return record.path.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
      const value = params[key];
      if (value === undefined) {
        throw new Error(`Parameter "${key}" is required for route "${name}"`);
      }
      return encodeURIComponent(String(value));
    });
  }
}

/** Global registry filled in while `createApp()` registers routes. */
export const namedRoutes = new RouteRegistry();

/** `route("users.show", { id: 5 })` -> `/api/users/5`. */
export function route(name: string, params: Record<string, string | number> = {}): string {
  return namedRoutes.url(name, params);
}

export interface AppRouter {
  get(name: string, path: string, ...handlers: RouteHandler[]): void;
  post(name: string, path: string, ...handlers: RouteHandler[]): void;
  put(name: string, path: string, ...handlers: RouteHandler[]): void;
  patch(name: string, path: string, ...handlers: RouteHandler[]): void;
  delete(name: string, path: string, ...handlers: RouteHandler[]): void;
}

/**
 * Thin wrapper over Hono: register handlers together with their names.
 *
 *   const router = createRouter(app);
 *   router.get("users.show", "/api/users/:id", users.show);
 */
export function createRouter(
  app: AppHono,
  registry: RouteRegistry = namedRoutes,
): AppRouter {
  // Hono has one overload per verb; here the handlers are passed through as is.
  const honoApp = app as unknown as Record<string, (path: string, ...handlers: RouteHandler[]) => void>;

  const bind = (method: "get" | "post" | "put" | "patch" | "delete") => {
    return (name: string, path: string, ...handlers: RouteHandler[]): void => {
      honoApp[method]?.(path, ...handlers);
      registry.register(name, method.toUpperCase(), path);
    };
  };

  return {
    get: bind("get"),
    post: bind("post"),
    put: bind("put"),
    patch: bind("patch"),
    delete: bind("delete"),
  };
}
