/**
 * Application configuration (similar to Laravel config).
 * In Workers, values come from `[vars]` in wrangler.toml / `wrangler secret`.
 * In Bun, values come from `process.env` (Bun loads `.env` automatically).
 */
import type { UploadKind } from "../Storage/types";

export type EnvMap = Record<string, string | undefined>;

export type AppEnv = "development" | "production" | "test";

export type SessionDriverName = "database" | "memory" | "file" | "cache";

export interface CorsConfig {
  /** Allowed origins; `["*"]` mirrors any origin (no credentials). */
  origins: string[];
  credentials: boolean;
  maxAgeSeconds: number;
}

export interface AppConfig {
  name: string;
  env: AppEnv;
  debug: boolean;
  apiToken: string;
  autoMigrate: boolean;
  queueName: string;
  queueMaxAttempts: number;
  queueBackoffSeconds: number;
  /** HMAC secret for JWTs. */
  jwtSecret: string;
  jwtIssuer: string;
  jwtTtlSeconds: number;
  refreshTtlSeconds: number;
  sessionCookie: string;
  sessionTtlSeconds: number;
  sessionSliding: boolean;
  /** [chance, total]: probability per request of pruning expired sessions. */
  sessionLottery: [number, number];
  rememberCookie: string;
  rememberTtlSeconds: number;
  sessionDriver: SessionDriverName;
  sessionFilesDir: string;
  uploadDir: string;
  uploadMaxBytes: number;
  uploadAllowed: UploadKind[];
  rateLimitMax: number;
  rateLimitWindow: number;
  rateLimitAuth: number;
  rateLimitRefresh: number;
  rateLimitUpload: number;
  cachePrefix: string;
  mailDriver: "log" | "resend";
  mailFrom: string;
  resendApiKey: string;
  appKey: string;
  locale: string;
  fallbackLocale: string;
  logChannel: "console" | "json";
  cors: CorsConfig;
  securityHeaders: boolean;
  maxBodyBytes: number;
  schedulerLockTtlSeconds: number;
}

/** Used to detect insecure default secrets in production. */
export const DEFAULT_JWT_SECRET = "dev-jwt-secret-change-me-before-production";
export const DEFAULT_APP_KEY = "dev-app-key-change-me-before-production";
export const DEFAULT_API_TOKEN = "dev-secret-token";

const SESSION_DRIVERS: SessionDriverName[] = ["database", "memory", "file", "cache"];
const UPLOAD_KINDS: UploadKind[] = ["image", "pdf"];

function readFromProcessEnv(key: string): string | undefined {
  // `process` does not exist in Workers without nodejs_compat, so always guard.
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

function asInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function asSessionDriver(value: string | undefined, fallback: SessionDriverName): SessionDriverName {
  return SESSION_DRIVERS.includes(value as SessionDriverName)
    ? (value as SessionDriverName)
    : fallback;
}

function asLottery(value: string | undefined, fallback: [number, number]): [number, number] {
  if (!value) return fallback;

  const [chanceRaw, totalRaw] = value.split("/");
  const chance = Number(chanceRaw);
  const total = Number(totalRaw);

  if (!Number.isInteger(chance) || !Number.isInteger(total) || total <= 0 || chance < 0) {
    return fallback;
  }

  return [Math.min(chance, total), total];
}

function asList(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;

  const parsed = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return parsed.length > 0 ? parsed : fallback;
}

function asUploadKinds(value: string | undefined, fallback: UploadKind[]): UploadKind[] {
  if (!value) return fallback;

  const parsed = value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item): item is UploadKind => UPLOAD_KINDS.includes(item as UploadKind));

  return parsed.length > 0 ? parsed : fallback;
}

export function loadConfig(env: EnvMap = {}): AppConfig {
  const get = (key: string, fallback = ""): string =>
    env[key] ?? readFromProcessEnv(key) ?? fallback;

  const rawEnv = get("APP_ENV", "development");
  const appEnv: AppEnv =
    rawEnv === "production" || rawEnv === "test" ? rawEnv : "development";

  const jwtSecret = get("APP_JWT_SECRET", DEFAULT_JWT_SECRET);
  const appKey = get("APP_KEY", DEFAULT_APP_KEY);
  if (appEnv === "production" && jwtSecret === DEFAULT_JWT_SECRET) {
    throw new Error(
      "APP_JWT_SECRET must be set in production. Generate one with: openssl rand -base64 48",
    );
  }
  if (appEnv === "production" && appKey === DEFAULT_APP_KEY) {
    throw new Error("APP_KEY must be set in production. Generate one with: openssl rand -base64 32");
  }

  const apiToken = get("APP_API_TOKEN", DEFAULT_API_TOKEN);
  if (appEnv === "production" && apiToken === DEFAULT_API_TOKEN) {
    throw new Error(
      "APP_API_TOKEN must be set in production, since the default is published in the docs",
    );
  }

  const corsOrigins = asList(get("CORS_ORIGINS"), ["*"]);
  const corsCredentials = asBool(get("CORS_CREDENTIALS"), false);
  if (corsCredentials && corsOrigins.includes("*")) {
    throw new Error(
      "CORS_CREDENTIALS=true needs explicit CORS_ORIGINS, because browsers reject credentials with a wildcard origin",
    );
  }

  return {
    name: get("APP_NAME", "Horrra"),
    env: appEnv,
    debug: asBool(get("APP_DEBUG"), appEnv === "development"),
    apiToken,
    autoMigrate: asBool(get("APP_AUTO_MIGRATE"), appEnv !== "production"),
    queueName: get("APP_QUEUE_NAME", "horrra-default"),
    queueMaxAttempts: asInt(get("QUEUE_MAX_ATTEMPTS"), 3),
    queueBackoffSeconds: asInt(get("QUEUE_BACKOFF"), 5),
    jwtSecret,
    jwtIssuer: get("APP_JWT_ISSUER", "horrra"),
    jwtTtlSeconds: asInt(get("APP_JWT_TTL"), 900),
    refreshTtlSeconds: asInt(get("REFRESH_TTL"), 60 * 60 * 24 * 30),
    sessionCookie: get("SESSION_COOKIE", "horrra_session"),
    sessionTtlSeconds: asInt(get("SESSION_TTL"), 7200),
    sessionSliding: asBool(get("SESSION_SLIDING"), true),
    sessionLottery: asLottery(get("SESSION_LOTTERY"), [2, 100]),
    rememberCookie: get("REMEMBER_COOKIE", "horrra_remember"),
    rememberTtlSeconds: asInt(get("REMEMBER_TTL"), 60 * 60 * 24 * 30),
    sessionDriver: asSessionDriver(get("SESSION_DRIVER"), "database"),
    sessionFilesDir: get("SESSION_FILES", "storage/framework/sessions"),
    uploadDir: get("UPLOAD_DIR", "storage/app"),
    uploadMaxBytes: asInt(get("UPLOAD_MAX_BYTES"), 5 * 1024 * 1024),
    uploadAllowed: asUploadKinds(get("UPLOAD_ALLOWED"), ["image", "pdf"]),
    rateLimitMax: asInt(get("RATE_LIMIT_MAX"), 60),
    rateLimitWindow: asInt(get("RATE_LIMIT_WINDOW"), 60),
    rateLimitAuth: asInt(get("RATE_LIMIT_AUTH"), 10),
    rateLimitRefresh: asInt(get("RATE_LIMIT_REFRESH"), 30),
    rateLimitUpload: asInt(get("RATE_LIMIT_UPLOAD"), 30),
    cachePrefix: get("CACHE_PREFIX", "horrra:cache:"),
    mailDriver: get("MAIL_DRIVER", "log") === "resend" ? "resend" : "log",
    mailFrom: get("MAIL_FROM", "no-reply@horrra.local"),
    resendApiKey: get("RESEND_API_KEY", ""),
    appKey,
    locale: get("APP_LOCALE", "en"),
    fallbackLocale: get("APP_FALLBACK_LOCALE", "en"),
    logChannel: get("LOG_CHANNEL", "console") === "json" ? "json" : "console",
    cors: {
      origins: corsOrigins,
      credentials: corsCredentials,
      maxAgeSeconds: asInt(get("CORS_MAX_AGE"), 600),
    },
    securityHeaders: asBool(get("SECURITY_HEADERS"), true),
    maxBodyBytes: asInt(get("MAX_BODY_BYTES"), 1024 * 1024),
    schedulerLockTtlSeconds: asInt(get("SCHEDULER_LOCK_TTL"), 300),
  };
}
