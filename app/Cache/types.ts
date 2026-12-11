/**
 * `CacheStore`: kontrak key-value dengan TTL, sengaja hanya 3 method supaya
 * backend apa pun bisa dipakai tanpa dependency baru.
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
    throw new Error(`Cache key tidak valid: "${key}"`);
  }
  return key;
}
