import { assertRateLimitKey, type RateLimitStore } from "./types";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  count: number;
  resetAt: Date;
}

/**
 * Penghitung rate limit dengan jendela tetap (fixed window).
 *
 * Logikanya kecil dan sengaja tidak menyimpan state sendiri, sehingga
 * middleware dan test memakai perilaku yang sama untuk driver apa pun.
 */
export class RateLimiter {
  constructor(private readonly store: RateLimitStore) {}

  async attempt(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error(`Batas rate limit tidak valid: ${limit}`);
    }
    if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
      throw new Error(`Jendela rate limit tidak valid: ${windowSeconds}`);
    }

    const hit = await this.store.hit(assertRateLimitKey(key), windowSeconds);

    return {
      allowed: hit.count <= limit,
      limit,
      remaining: Math.max(0, limit - hit.count),
      count: hit.count,
      resetAt: hit.resetAt,
    };
  }
}
