import { assertRateLimitKey, type RateLimitStore } from "./types";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  count: number;
  resetAt: Date;
}

/**
 * Rate limit counter using a fixed window.
 *
 * The logic is small and deliberately holds no state of its own, so
 * middleware and tests get the same behaviour for any driver.
 */
export class RateLimiter {
  constructor(private readonly store: RateLimitStore) {}

  async attempt(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error(`Invalid rate limit value: ${limit}`);
    }
    if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
      throw new Error(`Invalid rate limit window: ${windowSeconds}`);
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
