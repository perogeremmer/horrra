/**
 * Konfigurasi aplikasi (mirip config Laravel).
 * Di Workers, nilai datang dari `[vars]` di wrangler.toml / `wrangler secret`.
 * Di Bun, nilai datang dari `process.env` (Bun otomatis memuat `.env`).
 */
export type EnvMap = Record<string, string | undefined>;

export type AppEnv = "development" | "production" | "test";

export interface AppConfig {
  name: string;
  env: AppEnv;
  debug: boolean;
  apiToken: string;
  autoMigrate: boolean;
  queueName: string;
}

function readFromProcessEnv(key: string): string | undefined {
  // `process` tidak ada di Workers tanpa nodejs_compat, jadi selalu pakai guard.
  try {
    return typeof process !== "undefined" ? process.env?.[key] : undefined;
  } catch {
    return undefined;
  }
}

function asBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

export function loadConfig(env: EnvMap = {}): AppConfig {
  const get = (key: string, fallback = ""): string =>
    env[key] ?? readFromProcessEnv(key) ?? fallback;

  const rawEnv = get("APP_ENV", "development");
  const appEnv: AppEnv =
    rawEnv === "production" || rawEnv === "test" ? rawEnv : "development";

  return {
    name: get("APP_NAME", "Horrra"),
    env: appEnv,
    debug: asBool(get("APP_DEBUG"), appEnv === "development"),
    apiToken: get("APP_API_TOKEN", "dev-secret-token"),
    autoMigrate: asBool(get("APP_AUTO_MIGRATE"), appEnv !== "production"),
    queueName: get("APP_QUEUE_NAME", "horrra-default"),
  };
}
