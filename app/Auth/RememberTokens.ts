import { Database } from "@horrra/core/Database/Database";
import type { RememberTokenRow } from "../../database/schema";
import { randomToken, timingSafeEqual } from "@horrra/core/Support/encoding";
import { sha256 } from "@horrra/core/Support/hash";

export type { RememberTokenRow } from "../../database/schema";

export interface RememberMeta {
  userAgent?: string | null;
  ip?: string | null;
}

export interface IssuedRememberToken {
  /** Value written to the cookie: `selector:validator`. */
  cookieValue: string;
  expiresAt: Date;
  ttlSeconds: number;
}

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 30;

function now(): number {
  return Date.now();
}

function split(cookieValue: string): { selector: string; validator: string } | null {
  const [selector, validator] = cookieValue.split(":");
  if (!selector || !validator) return null;

  return { selector, validator };
}

/**
 * Remember me tokens, the selector/validator pattern.
 *
 * The cookie holds `selector:validator`. Only the selector is stored in clear
 * (for lookup) and the validator is stored as a sha256, so a leaked database
 * cannot be replayed as a cookie. Every use rotates the token.
 */
export const rememberTokens = {
  async issue(
    userId: number | string,
    meta: RememberMeta = {},
    ttlSeconds = DEFAULT_TTL_SECONDS,
  ): Promise<IssuedRememberToken> {
    const selector = randomToken(12);
    const validator = randomToken(32);
    const ttl = Math.max(60, Math.trunc(ttlSeconds));
    const expiresAt = new Date(now() + ttl * 1000);

    await Database.execute(
      `INSERT INTO remember_tokens
         (user_id, selector, validator_hash, expires_at, created_at, user_agent, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(userId),
        selector,
        await sha256(validator),
        expiresAt.toISOString(),
        new Date(now()).toISOString(),
        meta.userAgent?.slice(0, 255) ?? null,
        meta.ip?.slice(0, 64) ?? null,
      ],
    );

    return { cookieValue: `${selector}:${validator}`, expiresAt, ttlSeconds: ttl };
  },

  async find(cookieValue: string): Promise<RememberTokenRow | null> {
    const parts = split(cookieValue);
    if (!parts) return null;

    return Database.first<RememberTokenRow>(
      "SELECT * FROM remember_tokens WHERE selector = ? LIMIT 1",
      [parts.selector],
    );
  },

  /**
   * Validate a cookie, rotate it, and return the user id.
   *
   * The old row is deleted, so replaying the same cookie after a successful
   * login fails. Returns null for unknown, expired, or mismatched values.
   */
  async consume(
    cookieValue: string,
    meta: RememberMeta = {},
    ttlSeconds = DEFAULT_TTL_SECONDS,
  ): Promise<{ userId: number; token: IssuedRememberToken } | null> {
    const parts = split(cookieValue);
    if (!parts) return null;

    const row = await rememberTokens.find(cookieValue);
    if (!row) return null;

    const matches = timingSafeEqual(row.validator_hash, await sha256(parts.validator));
    if (!matches) {
      // Selector exists but the validator does not match: treat the cookie as
      // stolen and drop the row.
      await Database.execute("DELETE FROM remember_tokens WHERE selector = ?", [parts.selector]);
      return null;
    }

    if (new Date(row.expires_at).getTime() <= now()) {
      await Database.execute("DELETE FROM remember_tokens WHERE selector = ?", [parts.selector]);
      return null;
    }

    await Database.execute("DELETE FROM remember_tokens WHERE selector = ?", [parts.selector]);
    const token = await rememberTokens.issue(row.user_id, meta, ttlSeconds);

    return { userId: Number(row.user_id), token };
  },

  async revoke(cookieValue: string): Promise<boolean> {
    const parts = split(cookieValue);
    if (!parts) return false;

    const result = await Database.execute("DELETE FROM remember_tokens WHERE selector = ?", [
      parts.selector,
    ]);
    return result.changes > 0;
  },

  async revokeAllForUser(userId: number | string): Promise<number> {
    const result = await Database.execute("DELETE FROM remember_tokens WHERE user_id = ?", [
      Number(userId),
    ]);
    return result.changes;
  },

  /** Delete expired tokens. */
  async prune(): Promise<number> {
    const result = await Database.execute("DELETE FROM remember_tokens WHERE expires_at <= ?", [
      new Date(now()).toISOString(),
    ]);
    return result.changes;
  },
};
