/**
 * Contract for storing rate limit counts.
 *
 * Only two methods so the backend is easy to swap:
 * - memory   -> Map (test/dev)
 * - database -> `rate_limits` table (bun:sqlite + D1)
 * - custom   -> cache/KV: implement `hit()` with INCR + TTL
 */
export interface RateLimitHit {
  /** Request count in the current window (including the one just recorded). */
  count: number;
  /** When the window ends; after that the count starts from zero. */
  resetAt: Date;
}

export interface RateLimitStore {
  readonly name: string;
  /** Increase the count for `key`, starting a new window once the old one expires. */
  hit(key: string, windowSeconds: number): Promise<RateLimitHit>;
}

export const RATE_LIMIT_KEY_PATTERN = /^[A-Za-z0-9:_./-]{1,200}$/;

export function assertRateLimitKey(key: string): string {
  if (!RATE_LIMIT_KEY_PATTERN.test(key)) {
    throw new Error(`Invalid rate limit key: "${key}"`);
  }
  return key;
}
