import type { RateLimitHit, RateLimitStore } from "../types";

interface Entry {
  count: number;
  expiresAt: number;
}

/**
 * In-process memory rate limit (tests and development).
 * Data is lost when the process stops and is not shared across instances.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  readonly name = "memory";
  readonly #entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  async hit(key: string, windowSeconds: number): Promise<RateLimitHit> {
    const now = this.now();
    const existing = this.#entries.get(key);

    if (!existing || existing.expiresAt <= now) {
      const expiresAt = now + windowSeconds * 1000;
      this.#entries.set(key, { count: 1, expiresAt });
      return { count: 1, resetAt: new Date(expiresAt) };
    }

    existing.count += 1;
    return { count: existing.count, resetAt: new Date(existing.expiresAt) };
  }

  /** Delete windows that have already expired. */
  prune(): number {
    const now = this.now();
    let removed = 0;

    for (const [key, entry] of this.#entries) {
      if (entry.expiresAt <= now) {
        this.#entries.delete(key);
        removed += 1;
      }
    }

    return removed;
  }

  get size(): number {
    return this.#entries.size;
  }
}
