import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "@horrra/core/Session/Session";
import { MemorySessionStore } from "@horrra/core/Session/drivers/MemorySessionStore";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { FileSessionStore } from "@horrra/core/Session/drivers/FileSessionStore";
import { CacheSessionStore } from "@horrra/core/Session/drivers/CacheSessionStore";
import {
  bunRedisCacheStore,
  kvCacheStore,
  upstashCacheStore,
  type KvNamespaceLike,
  type RedisClientLike,
} from "@horrra/core/Cache/adapters";
import type { CacheStore } from "@horrra/core/Cache/types";
import { createTestContext, type TestContext } from "../helpers";
import { Database } from "@horrra/core/Database/Database";

const TTL = 7200;

describe("Session (memory store)", () => {
  test("stores and loads the data back", async () => {
    const store = new MemorySessionStore();

    const { session, existing } = await Session.start(store, { ttlSeconds: TTL });
    expect(existing).toBe(false);
    session.set("user_id", 7).set("cart", ["a"]);

    const id = session.getId();
    await session.save();

    const loaded = await Session.start(store, { id, ttlSeconds: TTL });
    expect(loaded.existing).toBe(true);
    expect(loaded.session.get<number>("user_id")).toBe(7);
    expect(loaded.session.get<string[]>("cart")).toEqual(["a"]);
    expect(loaded.session.getId()).toBe(id);
  });

  test("an invalid or missing id produces a new session", async () => {
    const store = new MemorySessionStore();

    for (const id of [undefined, "short", "../../etc/passwd", "a".repeat(200)]) {
      const { session, existing } = await Session.start(store, { id, ttlSeconds: TTL });
      expect(existing).toBe(false);
      expect(session.getId().length).toBeGreaterThanOrEqual(40);
    }
  });

  test("helper get/has/forget/pull/increment/clear", async () => {
    const store = new MemorySessionStore();
    const { session } = await Session.start(store, { ttlSeconds: TTL });

    session.set("a", 1);
    expect(session.has("a")).toBe(true);
    expect(session.get("missing", "default")).toBe("default");

    expect(session.increment("hits")).toBe(1);
    expect(session.increment("hits", 2)).toBe(3);

    expect(session.pull<number>("a")).toBe(1);
    expect(session.has("a")).toBe(false);

    session.set("b", 2);
    session.forget("b");
    expect(session.all()).toEqual({ hits: 3 });

    session.clear();
    expect(session.all()).toEqual({});
  });

  test("a flash value only survives one request", async () => {
    const store = new MemorySessionStore();

    const first = await Session.start(store, { ttlSeconds: TTL });
    first.session.flash("status", "Saved");
    // readable in the same request
    expect(first.session.get<string>("status")).toBe("Saved");
    const id = first.session.getId();
    await first.session.save();

    const second = await Session.start(store, { id, ttlSeconds: TTL });
    expect(second.session.get<string>("status")).toBe("Saved");
    await second.session.save();

    const third = await Session.start(store, { id, ttlSeconds: TTL });
    expect(third.session.get<string>("status")).toBeNull();
  });

  test("reflash extends the flash data", async () => {
    const store = new MemorySessionStore();

    const first = await Session.start(store, { ttlSeconds: TTL });
    first.session.flash("status", "ok");
    const id = first.session.getId();
    await first.session.save();

    const second = await Session.start(store, { id, ttlSeconds: TTL });
    second.session.reflash();
    await second.session.save();

    const third = await Session.start(store, { id, ttlSeconds: TTL });
    expect(third.session.get<string>("status")).toBe("ok");
  });

  test("regenerate replaces the id and discards the old one", async () => {
    const store = new MemorySessionStore();

    const { session } = await Session.start(store, { ttlSeconds: TTL });
    session.set("user_id", 1);
    const oldId = session.getId();
    await session.save();

    const loaded = await Session.start(store, { id: oldId, ttlSeconds: TTL });
    loaded.session.regenerate();
    const newId = loaded.session.getId();
    expect(newId).not.toBe(oldId);
    await loaded.session.save();

    expect(await store.read(oldId)).toBeNull();
    const after = await Session.start(store, { id: newId, ttlSeconds: TTL });
    expect(after.session.get<number>("user_id")).toBe(1);
  });

  test("invalidate clears the data and the id", async () => {
    const store = new MemorySessionStore();

    const { session } = await Session.start(store, { ttlSeconds: TTL });
    session.set("user_id", 1);
    const oldId = session.getId();
    await session.save();

    session.invalidate();
    await session.save();

    expect(await store.read(oldId)).toBeNull();
    expect(session.all()).toEqual({});
    expect(session.getId()).not.toBe(oldId);
  });

  test("destroy removes the session from the store", async () => {
    const store = new MemorySessionStore();

    const { session } = await Session.start(store, { ttlSeconds: TTL });
    session.set("a", 1);
    const id = session.getId();
    await session.save();

    session.destroy();
    await session.save();

    expect(await store.read(id)).toBeNull();
    expect(session.isDestroyed()).toBe(true);
  });

  test("an expired session cannot be read", async () => {
    let clock = 1_000_000;
    const store = new MemorySessionStore(() => clock);

    const { session } = await Session.start(store, { ttlSeconds: 60, now: () => clock });
    session.set("a", 1);
    const id = session.getId();
    await session.save();

    clock += 61_000;

    const loaded = await Session.start(store, { id, ttlSeconds: 60, now: () => clock });
    expect(loaded.existing).toBe(false);
    expect(await store.read(id)).toBeNull();
  });
});

describe("Session (database store)", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
    await Database.execute("DELETE FROM sessions");
  });

  test("roundtrip through the sessions table", async () => {
    const store = new DatabaseSessionStore();

    const { session } = await Session.start(store, { ttlSeconds: TTL });
    session.set("user_id", 42);
    const id = session.getId();
    await session.save();

    const row = await Database.first<{ id: string; payload: string }>(
      "SELECT id, payload FROM sessions WHERE id = ?",
      [id],
    );
    expect(row?.payload).toContain("user_id");

    const loaded = await Session.start(store, { id, ttlSeconds: TTL });
    expect(loaded.session.get<number>("user_id")).toBe(42);

    await store.delete(id);
    expect(await store.read(id)).toBeNull();
    expect(ctx.db).toBeDefined();
  });

  test("an expired session is deleted on read + prune", async () => {
    let clock = 2_000_000;
    const store = new DatabaseSessionStore(() => clock);

    const { session } = await Session.start(store, { ttlSeconds: 60, now: () => clock });
    session.set("a", 1);
    const id = session.getId();
    await session.save();

    clock += 120_000;

    expect(await store.read(id)).toBeNull();
    const leftover = await Database.first("SELECT id FROM sessions WHERE id = ?", [id]);
    expect(leftover).toBeNull();
    expect(await store.prune()).toBeGreaterThanOrEqual(0);
  });

  test("a second write updates the same row", async () => {
    const store = new DatabaseSessionStore();
    const expiresAt = new Date(Date.now() + TTL * 1000);

    await store.write("a".repeat(43), { data: { n: 1 } }, expiresAt);
    await store.write("a".repeat(43), { data: { n: 2 } }, expiresAt);

    const rows = await Database.query("SELECT id FROM sessions");
    expect(rows).toHaveLength(1);
    expect(await store.read("a".repeat(43))).toMatchObject({ data: { n: 2 } });
  });
});

describe("Session (file store)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "horrra-session-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("roundtrip through a file", async () => {
    const store = new FileSessionStore(dir);
    const expiresAt = new Date(Date.now() + 60_000);
    const id = "a".repeat(43);

    await store.write(id, { data: { user_id: 9 } }, expiresAt);
    expect(await store.read(id)).toMatchObject({ data: { user_id: 9 } });

    await store.delete(id);
    expect(await store.read(id)).toBeNull();
    // deleting a file that is already gone does not throw
    await store.delete(id);
  });

  test("an expired file is cleaned up on read", async () => {
    let clock = 5_000_000;
    const store = new FileSessionStore(dir, () => clock);
    const id = "b".repeat(43);

    await store.write(id, { data: { a: 1 } }, new Date(clock + 1000));
    clock += 5_000;

    expect(await store.read(id)).toBeNull();
  });

  test("rejects an invalid id (anti path traversal)", async () => {
    const store = new FileSessionStore(dir);

    await expect(store.read("../../etc/passwd")).rejects.toThrow(/Invalid session id/);
    await expect(
      store.write("../x", {}, new Date(Date.now() + 1000)),
    ).rejects.toThrow(/Invalid session id/);
  });
});

/** Fake CacheStore with a TTL, used to test CacheSessionStore + adapters. */
function fakeCacheStore(): CacheStore & { entries: Map<string, { value: string; ttl: number }> } {
  const entries = new Map<string, { value: string; ttl: number }>();

  return {
    name: "fake",
    entries,
    async get(key) {
      return entries.get(key)?.value ?? null;
    },
    async set(key, value, ttlSeconds) {
      entries.set(key, { value, ttl: ttlSeconds });
    },
    async delete(key) {
      entries.delete(key);
    },
  };
}

describe("Session (cache store)", () => {
  test("roundtrip and the TTL derived from expiresAt", async () => {
    const cache = fakeCacheStore();
    const store = new CacheSessionStore(cache);
    const id = "c".repeat(43);

    await store.write(id, { data: { user_id: 3 } }, new Date(Date.now() + 90_000));
    expect(await store.read(id)).toMatchObject({ data: { user_id: 3 } });
    expect(cache.entries.get(`horrra:session:${id}`)?.ttl).toBeGreaterThan(0);
    expect(cache.entries.get(`horrra:session:${id}`)?.ttl).toBeLessThanOrEqual(90);

    await store.delete(id);
    expect(await store.read(id)).toBeNull();
  });

  test("an expired entry is treated as missing", async () => {
    const cache = fakeCacheStore();
    let clock = 9_000_000;
    const store = new CacheSessionStore(cache, { now: () => clock });
    const id = "d".repeat(43);

    await store.write(id, { data: { a: 1 } }, new Date(clock + 1000));
    clock += 2_000;
    expect(await store.read(id)).toBeNull();
  });

  test("rejects an invalid id", async () => {
    const store = new CacheSessionStore(fakeCacheStore());
    expect(await store.read("short")).toBeNull();
    await expect(store.write("x", {}, new Date(Date.now() + 1000))).rejects.toThrow();
  });
});

describe("cache adapters", () => {
  test("kvCacheStore uses a prefix + an expirationTtl of at least 60", async () => {
    const calls: { key: string; value: string; ttl?: number }[] = [];
    const kv: KvNamespaceLike = {
      async get(key) {
        return calls.find((call) => call.key === key)?.value ?? null;
      },
      async put(key, value, options) {
        calls.push({ key, value, ttl: options?.expirationTtl });
      },
      async delete(key) {
        calls.push({ key, value: "" });
      },
    };

    const store = kvCacheStore(kv, { prefix: "app:" });
    await store.set("k", "v", 5);
    expect(calls[0]).toEqual({ key: "app:k", value: "v", ttl: 60 });
    expect(await store.get("k")).toBe("v");
    await store.delete("k");
  });

  test("bunRedisCacheStore uses SET key value EX ttl", async () => {
    const data = new Map<string, string>();
    const commands: unknown[][] = [];
    const client: RedisClientLike = {
      async get(key) {
        return data.get(key) ?? null;
      },
      async set(key, value, mode, ttl) {
        commands.push([key, value, mode, ttl]);
        data.set(key, value);
        return "OK";
      },
      async del(...keys) {
        for (const key of keys) data.delete(key);
        return 1;
      },
    };

    const store = bunRedisCacheStore(client, { prefix: "s:" });
    await store.set("id", "payload", 120);
    expect(commands[0]).toEqual(["s:id", "payload", "EX", 120]);
    expect(await store.get("id")).toBe("payload");
    await store.delete("id");
    expect(await store.get("id")).toBeNull();
  });

  test("upstashCacheStore sends Redis commands as JSON", async () => {
    const sent: unknown[][] = [];
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const command = JSON.parse(String(init?.body)) as unknown[];
      sent.push(command);

      const result =
        command[0] === "GET" ? "value" : command[0] === "DEL" ? 1 : "OK";

      return new Response(JSON.stringify({ result }), {
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const store = upstashCacheStore({
      url: "https://example.upstash.io/",
      token: "token",
      fetchImpl,
      prefix: "app:",
    });

    await store.set("k", "v", 30);
    expect(sent[0]).toEqual(["SET", "app:k", "v", "EX", 30]);
    expect(await store.get("k")).toBe("value");
    await store.delete("k");
    expect(sent.at(-1)).toEqual(["DEL", "app:k"]);
  });

  test("upstashCacheStore throws errors from the server", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: "WRONGPASS" }), { status: 200 })) as unknown as typeof fetch;

    const store = upstashCacheStore({ url: "https://x.upstash.io", token: "t", fetchImpl });
    await expect(store.get("k")).rejects.toThrow(/WRONGPASS/);
  });
});
