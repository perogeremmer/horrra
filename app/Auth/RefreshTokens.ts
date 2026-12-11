import { Database } from "../Database/Database";
import type { Row } from "../Database/types";
import { randomToken } from "../Support/encoding";
import { sha256 } from "../Support/hash";

export interface RefreshTokenRow extends Row {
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

export interface RefreshTokenMeta {
  userAgent?: string | null;
  ip?: string | null;
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
  ttlSeconds: number;
}

export class RefreshTokenError extends Error {
  constructor(
    message: string,
    readonly reason: "invalid" | "expired" | "revoked" | "unknown",
  ) {
    super(message);
    this.name = "RefreshTokenError";
  }
}

function now(): number {
  return Date.now();
}

/**
 * Opaque refresh tokens, stored hashed.
 *
 * The raw token only exists in the HTTP response; the database keeps its
 * sha256, so a leaked database dump cannot be replayed against the API.
 *
 * Rotation is the default: every refresh revokes the old token and issues a
 * new one. Reusing a revoked token is treated as a compromise and revokes
 * every token for that user.
 */
let defaultTtlSeconds = 60 * 60 * 24 * 30;

export const refreshTokens = {
  get ttlSeconds(): number {
    return defaultTtlSeconds;
  },

  configure(ttlSeconds: number): void {
    defaultTtlSeconds = Math.max(60, Math.trunc(ttlSeconds));
  },

  async issue(
    userId: number | string,
    meta: RefreshTokenMeta = {},
    ttlSeconds = defaultTtlSeconds,
  ): Promise<IssuedRefreshToken> {
    const token = randomToken(32);
    const ttl = Math.max(60, Math.trunc(ttlSeconds));
    const expiresAt = new Date(now() + ttl * 1000);

    await Database.execute(
      `INSERT INTO refresh_tokens
         (user_id, token_hash, expires_at, revoked_at, created_at, last_used_at, user_agent, ip)
       VALUES (?, ?, ?, NULL, ?, NULL, ?, ?)`,
      [
        Number(userId),
        await sha256(token),
        expiresAt.toISOString(),
        new Date(now()).toISOString(),
        meta.userAgent?.slice(0, 255) ?? null,
        meta.ip?.slice(0, 64) ?? null,
      ],
    );

    return { token, expiresAt, ttlSeconds: ttl };
  },

  /** Look a token up by hash; returns revoked and expired rows too. */
  async find(token: string): Promise<RefreshTokenRow | null> {
    if (!token) return null;

    return Database.first<RefreshTokenRow>(
      "SELECT * FROM refresh_tokens WHERE token_hash = ? LIMIT 1",
      [await sha256(token)],
    );
  },

  async revoke(token: string): Promise<boolean> {
    const row = await refreshTokens.find(token);
    if (!row || row.revoked_at !== null) return false;

    await Database.execute("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?", [
      new Date(now()).toISOString(),
      row.id,
    ]);
    return true;
  },

  async revokeAllForUser(userId: number | string): Promise<number> {
    const result = await Database.execute(
      "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
      [new Date(now()).toISOString(), Number(userId)],
    );
    return result.changes;
  },

  /**
   * Validate a token without rotating it. Throws `RefreshTokenError` with a
   * reason that callers map to a 401.
   */
  async validate(token: string): Promise<RefreshTokenRow> {
    const row = await refreshTokens.find(token);
    if (!row) throw new RefreshTokenError("Refresh token is not recognized", "unknown");

    if (row.revoked_at !== null) {
      // Reuse of a rotated token: assume the token leaked.
      await refreshTokens.revokeAllForUser(row.user_id);
      throw new RefreshTokenError("Refresh token was already used", "revoked");
    }

    if (new Date(row.expires_at).getTime() <= now()) {
      throw new RefreshTokenError("Refresh token has expired", "expired");
    }

    return row;
  },

  /** Revoke the current token and issue a replacement for the same user. */
  async rotate(
    token: string,
    meta: RefreshTokenMeta = {},
    ttlSeconds = defaultTtlSeconds,
  ): Promise<{ user_id: number; token: IssuedRefreshToken }> {
    const row = await refreshTokens.validate(token);

    const fresh = randomToken(32);
    const ttl = Math.max(60, Math.trunc(ttlSeconds));
    const expiresAt = new Date(now() + ttl * 1000);
    const timestamp = new Date(now()).toISOString();
    const freshHash = await sha256(fresh);

    // Rotation is one portable batch: revoke the old row and insert the new one.
    await Database.transaction((tx) => {
      tx.execute("UPDATE refresh_tokens SET revoked_at = ?, last_used_at = ? WHERE id = ?", [
        timestamp,
        timestamp,
        row.id,
      ]);
      tx.execute(
        `INSERT INTO refresh_tokens
           (user_id, token_hash, expires_at, revoked_at, created_at, last_used_at, user_agent, ip)
         VALUES (?, ?, ?, NULL, ?, NULL, ?, ?)`,
        [
          Number(row.user_id),
          freshHash,
          expiresAt.toISOString(),
          timestamp,
          meta.userAgent?.slice(0, 255) ?? null,
          meta.ip?.slice(0, 64) ?? null,
        ],
      );
    });

    return { user_id: Number(row.user_id), token: { token: fresh, expiresAt, ttlSeconds: ttl } };
  },

  /** Delete tokens that expired or were revoked long ago. */
  async prune(olderThanDays = 7): Promise<number> {
    const cutoff = new Date(now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString();

    const result = await Database.execute(
      "DELETE FROM refresh_tokens WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)",
      [new Date(now()).toISOString(), cutoff],
    );
    return result.changes;
  },
};
