/**
 * `CacheStore`: a key-value contract with TTL, deliberately only 3 methods so
 * that any backend can be used without a new dependency.
 */
export interface CacheStore {
  readonly name: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export const CACHE_KEY_PATTERN = /^[A-Za-z0-9:_.-]{1,200}$/;

export function assertCacheKey(key: string): string {
  if (!CACHE_KEY_PATTERN.test(key)) {
    throw new Error(`Invalid cache key: "${key}"`);
  }
  return key;
}
