import type { Handler, MiddlewareHandler } from "hono";
import type { AppEnv, AppHono } from "./context";

export type RouteHandler = MiddlewareHandler<AppEnv> | Handler<AppEnv>;

export interface NamedRoute {
  name: string;
  method: string;
  path: string;
}

/**
 * Registry nama route: analog `Route::name()` di Laravel.
 *
 * Nama dipakai untuk membangun URL (`route("users.show", { id: 5 })`) dan
 * untuk `route:list`. Path tetap ditulis di `routes/*.ts`, jadi registry ini
 * hanya memetakan nama ke path yang benar-benar didaftarkan.
 */
export class RouteRegistry {
  readonly #routes = new Map<string, NamedRoute>();

  register(name: string, method: string, path: string): this {
    if (!name.trim()) throw new Error("Nama route wajib diisi");

    const normalizedMethod = method.toUpperCase();
    const existing = this.#routes.get(name);

    if (existing) {
      // Aplikasi kedua dalam proses yang sama (test) boleh mendaftarkan
      // route yang sama; nama yang bentrok dengan path lain tetap error.
      if (existing.method === normalizedMethod && existing.path === path) return this;

      throw new Error(
        `Nama route "${name}" sudah dipakai untuk ${existing.method} ${existing.path}`,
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

  /** Ganti `:param` dengan nilai dari `params`, sisanya di-encode. */
  url(name: string, params: Record<string, string | number> = {}): string {
    const record = this.#routes.get(name);

    if (!record) {
      const available = this.all()
        .map((item) => item.name)
        .join(", ");
      throw new Error(`Route "${name}" tidak terdaftar. Tersedia: ${available || "-"}`);
    }

    return record.path.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
      const value = params[key];
      if (value === undefined) {
        throw new Error(`Parameter "${key}" wajib diisi untuk route "${name}"`);
      }
      return encodeURIComponent(String(value));
    });
  }
}

/** Registry global yang diisi saat `createApp()` mendaftarkan route. */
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
 * Pembungkus tipis di atas Hono: daftarkan handler sekaligus namanya.
 *
 *   const router = createRouter(app);
 *   router.get("users.show", "/api/users/:id", users.show);
 */
export function createRouter(
  app: AppHono,
  registry: RouteRegistry = namedRoutes,
): AppRouter {
  // Hono punya overload per-verb; di sini handler diteruskan apa adanya.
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
