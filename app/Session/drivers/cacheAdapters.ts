/**
 * `CacheStore`: kontrak key-value dengan TTL, sengaja hanya 3 method supaya
 * backend apa pun bisa dipakai untuk session tanpa dependency baru.
 */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Bentuk minimal Cloudflare KV (binding `KV_NAMESPACE`). */
export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Bentuk minimal `Bun.RedisClient` (get/set/del). */
export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", ttlSeconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
}

export interface CacheStoreOptions {
  /** Prefix key, misalnya "horrra:" untuk berbagi Redis dengan aplikasi lain. */
  prefix?: string;
}

function prefixer(prefix: string | undefined): (key: string) => string {
  return (key) => (prefix ? `${prefix}${key}` : key);
}

/** Cloudflare KV: portabel di Workers, TTL native. */
export function kvCacheStore(
  kv: KvNamespaceLike,
  options: CacheStoreOptions = {},
): CacheStore {
  const key = prefixer(options.prefix);

  return {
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

/** Redis di Bun, memakai `Bun.RedisClient` tanpa dependency tambahan. */
export function bunRedisCacheStore(
  client: RedisClientLike,
  options: CacheStoreOptions = {},
): CacheStore {
  const key = prefixer(options.prefix);

  return {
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
  /** REST URL, contoh: https://xxx.upstash.io */
  url: string;
  token: string;
  /** Untuk test. */
  fetchImpl?: typeof fetch;
}

/**
 * Upstash Redis REST: pilihan Redis untuk Cloudflare Workers (fetch, bukan TCP).
 * Memakai format perintah Redis sebagai array JSON.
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
      throw new Error(`Upstash gagal (${response.status}): ${await response.text()}`);
    }

    const payload = (await response.json()) as { result?: unknown; error?: string };
    if (payload.error) throw new Error(`Upstash: ${payload.error}`);
    return payload.result ?? null;
  }

  return {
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
