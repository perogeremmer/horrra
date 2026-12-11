import type { CacheStore } from "../../Cache/types";
import { isSessionId, type SessionPayload, type SessionStore } from "../types";

interface CacheEntry {
  expiresAt: number;
  payload: SessionPayload;
}

export interface CacheSessionStoreOptions {
  /** Prefix key di cache (default `horrra:session:`). */
  prefix?: string;
  now?: () => number;
}

/**
 * Driver session berbasis cache (Redis, Cloudflare KV, Upstash, memcached).
 *
 * Backend cukup mengimplementasikan `CacheStore` (get/set/del + TTL), jadi
 * Redis di Bun dan KV di Workers memakai driver yang sama.
 */
export class CacheSessionStore implements SessionStore {
  readonly name = "cache";
  readonly #prefix: string;
  readonly #now: () => number;

  constructor(
    private readonly cache: CacheStore,
    options: CacheSessionStoreOptions = {},
  ) {
    this.#prefix = options.prefix ?? "horrra:session:";
    this.#now = options.now ?? Date.now;
  }

  #key(id: string): string {
    return `${this.#prefix}${id}`;
  }

  async read(id: string): Promise<SessionPayload | null> {
    if (!isSessionId(id)) return null;

    const raw = await this.cache.get(this.#key(id));
    if (!raw) return null;

    try {
      const entry = JSON.parse(raw) as CacheEntry;
      if (!entry || typeof entry !== "object" || entry.expiresAt <= this.#now()) {
        await this.delete(id);
        return null;
      }
      return entry.payload ?? null;
    } catch {
      await this.delete(id);
      return null;
    }
  }

  async write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void> {
    if (!isSessionId(id)) throw new Error("Session id tidak valid");

    const entry: CacheEntry = { expiresAt: expiresAt.getTime(), payload };
    const ttl = Math.max(1, Math.ceil((expiresAt.getTime() - this.#now()) / 1000));
    await this.cache.set(this.#key(id), JSON.stringify(entry), ttl);
  }

  async delete(id: string): Promise<void> {
    if (!isSessionId(id)) return;
    await this.cache.delete(this.#key(id));
  }
}
