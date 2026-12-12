import type { CacheStore } from "../types";

interface Entry {
  value: string;
  expiresAt: number;
}

/**
 * In-process memory cache: for development and tests.
 * Data is lost when the process stops and is not shared across instances.
 */
export class MemoryCacheStore implements CacheStore {
  readonly name = "memory";
  readonly #entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(key: string): Promise<string | null> {
    const entry = this.#entries.get(key);
    if (!entry) return null;

    if (entry.expiresAt <= this.now()) {
      this.#entries.delete(key);
      return null;
    }

    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    const ttl = Math.max(1, Math.ceil(ttlSeconds));
    this.#entries.set(key, { value, expiresAt: this.now() + ttl * 1000 });
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }

  /** Count of stored entries, including ones not yet evicted (for tests). */
  get size(): number {
    return this.#entries.size;
  }

  clear(): void {
    this.#entries.clear();
  }
}
