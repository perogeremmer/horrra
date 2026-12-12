import { Database } from "@horrra/core/Database/Database";
import { assertRateLimitKey, type RateLimitHit, type RateLimitStore } from "../types";

interface RateLimitRow {
  hits: number;
  expires_at: string;
}

/**
 * Rate limiting in the `rate_limits` table, portable between bun:sqlite and D1.
 *
 * A single UPSERT statement with RETURNING keeps the count atomic, so
 * two parallel requests cannot both read the old count.
 */
export class DatabaseRateLimitStore implements RateLimitStore {
  readonly name = "database";

  constructor(private readonly now: () => number = Date.now) {}

  async hit(key: string, windowSeconds: number): Promise<RateLimitHit> {
    const safeKey = assertRateLimitKey(key);
    const now = this.now();
    const nowIso = new Date(now).toISOString();
    const expiresIso = new Date(now + windowSeconds * 1000).toISOString();

    const row = await Database.first<RateLimitRow>(
      `INSERT INTO rate_limits (key, hits, expires_at) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         hits = CASE WHEN rate_limits.expires_at <= ? THEN 1 ELSE rate_limits.hits + 1 END,
         expires_at = CASE
           WHEN rate_limits.expires_at <= ? THEN excluded.expires_at
           ELSE rate_limits.expires_at
         END
       RETURNING hits, expires_at`,
      [safeKey, expiresIso, nowIso, nowIso],
    );

    if (!row) {
      // RETURNING produced no row: count it as a new window.
      return { count: 1, resetAt: new Date(expiresIso) };
    }

    return { count: Number(row.hits), resetAt: new Date(row.expires_at) };
  }

  /** Clean up expired windows (called by cron). */
  async prune(): Promise<number> {
    const result = await Database.execute("DELETE FROM rate_limits WHERE expires_at <= ?", [
      new Date(this.now()).toISOString(),
    ]);
    return result.changes;
  }
}
