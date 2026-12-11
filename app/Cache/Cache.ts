import type { CacheStore } from "./types";
import { assertCacheKey } from "./types";

const DEFAULT_TTL_SECONDS = 300;

let activeStore: CacheStore | undefined;

function store(): CacheStore {
  if (!activeStore) {
    throw new Error(
      "Cache belum dikonfigurasi. Panggil Cache.use(store) atau buat app lewat createApp().",
    );
  }
  return activeStore;
}

function serialize(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/**
 * Facade cache, analog `Cache::` di Laravel.
 *
 *   await Cache.put("user:1", user, 60);
 *   const user = await Cache.get<UserRow>("user:1");
 *   const stats = await Cache.remember("stats", 30, () => loadStats());
 *
 * Nilai disimpan sebagai JSON, jadi object/array/number/boolean aman.
 */
export const Cache = {
  use(next: CacheStore): void {
    activeStore = next;
  },

  get driver(): CacheStore {
    return store();
  },

  async get<T = unknown>(key: string): Promise<T | null> {
    const raw = await store().get(assertCacheKey(key));
    if (raw === null) return null;

    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  async put(key: string, value: unknown, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
    await store().set(assertCacheKey(key), serialize(value), ttlSeconds);
  },

  async has(key: string): Promise<boolean> {
    return (await store().get(assertCacheKey(key))) !== null;
  },

  async forget(key: string): Promise<void> {
    await store().delete(assertCacheKey(key));
  },

  /**
   * Ambil dari cache, atau hitung lalu simpan.
   * Nilai `null` dari callback tidak di-cache; panggilan berikutnya menghitung ulang.
   */
  async remember<T>(
    key: string,
    ttlSeconds: number,
    callback: () => T | Promise<T>,
  ): Promise<T> {
    const cached = await Cache.get<T>(key);
    if (cached !== null) return cached;

    const value = await callback();
    if (value !== null && value !== undefined) await Cache.put(key, value, ttlSeconds);

    return value;
  },

  /**
   * Naikkan nilai numerik. Bukan operasi atomik: untuk hitungan yang harus
   * tepat di banyak instance, pakai INCR di backend cache atau tabel database.
   */
  async increment(key: string, amount = 1, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<number> {
    const current = (await Cache.get<number>(key)) ?? 0;
    const next = (typeof current === "number" ? current : 0) + amount;

    await Cache.put(key, next, ttlSeconds);
    return next;
  },
};
