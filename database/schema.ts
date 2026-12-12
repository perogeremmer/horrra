/**
 * Single source of truth for table shapes.
 *
 * Row types flow into `BaseModel<Row>`, so a column typo in a model or a
 * controller fails `tsc` instead of hitting SQLite. The column lists are
 * checked against the real database by `bun run schema:check`, which runs in
 * CI, so a migration that forgets a column fails there instead of in
 * production.
 */
import { defineTable } from "@horrra/core/Database/SchemaTable";
import type { TableSchema } from "@horrra/core/Database/SchemaTable";

// Re-exported so the app keeps one import site for schema helpers.
export { defineTable };
export type { TableSchema };

/* ------------------------------------------------------------------- users */

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string | null;
  role: string;
  created_at: string;
  updated_at: string;
}

export const users = defineTable<UserRow>("users", [
  "id",
  "name",
  "email",
  "password_hash",
  "role",
  "created_at",
  "updated_at",
]);

/* ------------------------------------------------------------------- posts */

export interface PostRow {
  id: number;
  user_id: number;
  title: string;
  body: string;
  published: number;
  created_at: string;
  updated_at: string;
}

export const posts = defineTable<PostRow>("posts", [
  "id",
  "user_id",
  "title",
  "body",
  "published",
  "created_at",
  "updated_at",
]);

/* ----------------------------------------------------------------- uploads */

export interface UploadRow {
  id: number;
  user_id: number | null;
  path: string;
  original_name: string;
  mime: string;
  size: number;
  created_at: string;
  updated_at: string;
}

export const uploads = defineTable<UploadRow>("uploads", [
  "id",
  "user_id",
  "path",
  "original_name",
  "mime",
  "size",
  "created_at",
  "updated_at",
]);

/* ----------------------------------------------------------- notifications */

export interface NotificationRow {
  id: number;
  notifiable_id: number;
  type: string;
  data: string;
  read_at: string | null;
  created_at: string | null;
}

export const notifications = defineTable<NotificationRow>("notifications", [
  "id",
  "notifiable_id",
  "type",
  "data",
  "read_at",
  "created_at",
]);

/* --------------------------------------------------------- refresh tokens */

export interface RefreshTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string | null;
  last_used_at: string | null;
  user_agent: string | null;
  ip: string | null;
}

export const refreshTokens = defineTable<RefreshTokenRow>("refresh_tokens", [
  "id",
  "user_id",
  "token_hash",
  "expires_at",
  "revoked_at",
  "created_at",
  "last_used_at",
  "user_agent",
  "ip",
]);

/* ------------------------------------------------------- remember tokens */

export interface RememberTokenRow {
  id: number;
  user_id: number;
  selector: string;
  validator_hash: string;
  expires_at: string;
  created_at: string | null;
  user_agent: string | null;
  ip: string | null;
}

export const rememberTokens = defineTable<RememberTokenRow>("remember_tokens", [
  "id",
  "user_id",
  "selector",
  "validator_hash",
  "expires_at",
  "created_at",
  "user_agent",
  "ip",
]);

/* ------------------------------------------------------------- failed jobs */

export interface FailedJobRow {
  id: number;
  uuid: string;
  job: string;
  payload: string;
  error: string;
  attempts: number;
  failed_at: string;
}

export const failedJobs = defineTable<FailedJobRow>("failed_jobs", [
  "id",
  "uuid",
  "job",
  "payload",
  "error",
  "attempts",
  "failed_at",
]);

/* -------------------------------------------------------- scheduler locks */

export interface SchedulerLockRow {
  name: string;
  owner: string;
  locked_until: string;
}

export const schedulerLocks = defineTable<SchedulerLockRow>("scheduler_locks", [
  "name",
  "owner",
  "locked_until",
]);

/* ------------------------------------------------- session, rate, activity */

export interface SessionRow {
  id: string;
  payload: string;
  expires_at: string;
  last_activity: string | null;
}

export const sessions = defineTable<SessionRow>("sessions", [
  "id",
  "payload",
  "expires_at",
  "last_activity",
]);

export interface RateLimitRow {
  key: string;
  hits: number;
  expires_at: string;
}

export const rateLimits = defineTable<RateLimitRow>("rate_limits", ["key", "hits", "expires_at"]);

export interface ActivityLogRow {
  id: number;
  event: string;
  payload: string | null;
  created_at: string;
}

export const activityLogs = defineTable<ActivityLogRow>("activity_logs", [
  "id",
  "event",
  "payload",
  "created_at",
]);

/* -------------------------------------------------------------- migrations */

export interface MigrationRow {
  id: number;
  name: string;
  batch: number;
  applied_at: string;
}

export const migrationsTable = defineTable<MigrationRow>("migrations", [
  "id",
  "name",
  "batch",
  "applied_at",
]);

export const schemaTables = {
  users,
  posts,
  uploads,
  notifications,
  refreshTokens,
  failedJobs,
  rememberTokens,
  schedulerLocks,
  sessions,
  rateLimits,
  activityLogs,
  migrations: migrationsTable,
} as const;

/** Explicit row type per table, used by `BaseModel<Row>` and `RowFor`. */
export interface TableRows {
  users: UserRow;
  posts: PostRow;
  uploads: UploadRow;
  notifications: NotificationRow;
  refreshTokens: RefreshTokenRow;
  failedJobs: FailedJobRow;
  rememberTokens: RememberTokenRow;
  schedulerLocks: SchedulerLockRow;
  sessions: SessionRow;
  rateLimits: RateLimitRow;
  activityLogs: ActivityLogRow;
  migrations: MigrationRow;
}

export type TableName = keyof TableRows;
export type RowFor<T extends TableName> = TableRows[T];
