import type { CacheStore } from "./types";

/** Minimal shape of Cloudflare KV (binding `KV_NAMESPACE`). */
export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Minimal shape of `Bun.RedisClient` (get/set/del). */
export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", ttlSeconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
}

export interface CacheStoreOptions {
  /** Key prefix, for example "horrra:" to share Redis with another app. */
  prefix?: string;
}

function prefixer(prefix: string | undefined): (key: string) => string {
  return (key) => (prefix ? `${prefix}${key}` : key);
}

/** Cloudflare KV: portable on Workers, native TTL. */
export function kvCacheStore(
  kv: KvNamespaceLike,
  options: CacheStoreOptions = {},
): CacheStore {
  const key = prefixer(options.prefix);

  return {
    name: "kv",
    async get(name) {
      return kv.get(key(name));
    },
    async set(name, value, ttlSeconds) {
      await kv.put(key(name), value, { expirationTtl: Math.max(60, Math.ceil(ttlSeconds)) });
    },
    async delete(name) {
      await kv.delete(key(name));
    },
  };
}

/** Redis on Bun, using `Bun.RedisClient` without extra dependencies. */
export function bunRedisCacheStore(
  client: RedisClientLike,
  options: CacheStoreOptions = {},
): CacheStore {
  const key = prefixer(options.prefix);

  return {
    name: "redis",
    async get(name) {
      return client.get(key(name));
    },
    async set(name, value, ttlSeconds) {
      await client.set(key(name), value, "EX", Math.max(1, Math.ceil(ttlSeconds)));
    },
    async delete(name) {
      await client.del(key(name));
    },
  };
}

export interface UpstashOptions extends CacheStoreOptions {
  /** REST URL, example: https://xxx.upstash.io */
  url: string;
  token: string;
  /** For tests. */
  fetchImpl?: typeof fetch;
}

/**
 * Upstash Redis REST: the Redis option for Cloudflare Workers (fetch, not TCP).
 * Uses the Redis command format as a JSON array.
 */
export function upstashCacheStore(options: UpstashOptions): CacheStore {
  const key = prefixer(options.prefix);
  const doFetch = options.fetchImpl ?? fetch;
  const url = options.url.replace(/\/+$/, "");

  async function command(...args: (string | number)[]): Promise<unknown> {
    const response = await doFetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${options.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
    });

    if (!response.ok) {
      throw new Error(`Upstash failed (${response.status}): ${await response.text()}`);
    }

    const payload = (await response.json()) as { result?: unknown; error?: string };
    if (payload.error) throw new Error(`Upstash: ${payload.error}`);
    return payload.result ?? null;
  }

  return {
    name: "upstash",
    async get(name) {
      const result = await command("GET", key(name));
      return typeof result === "string" ? result : null;
    },
    async set(name, value, ttlSeconds) {
      await command("SET", key(name), value, "EX", Math.max(1, Math.ceil(ttlSeconds)));
    },
    async delete(name) {
      await command("DEL", key(name));
    },
  };
}
