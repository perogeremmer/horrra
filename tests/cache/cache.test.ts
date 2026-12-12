import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Cache } from "@horrra/core/Cache/Cache";
import { MemoryCacheStore } from "@horrra/core/Cache/drivers/MemoryCacheStore";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("MemoryCacheStore", () => {
  test("stores a value with a TTL", async () => {
    let clock = 1_000_000;
    const store = new MemoryCacheStore(() => clock);

    await store.set("a", "one", 10);
    expect(await store.get("a")).toBe("one");

    clock += 9_000;
    expect(await store.get("a")).toBe("one");

    clock += 2_000;
    expect(await store.get("a")).toBeNull();
    expect(store.size).toBe(0); // expired entries are removed when read
  });

  test("delete and clear", async () => {
    const store = new MemoryCacheStore();

    await store.set("a", "1", 10);
    await store.set("b", "2", 10);
    await store.delete("a");
    expect(await store.get("a")).toBeNull();

    store.clear();
    expect(await store.get("b")).toBeNull();
  });
});

describe("Cache facade", () => {
  test("put/get stores objects as JSON", async () => {
    await Cache.put("user:1", { id: 1, email: "a@b.c" }, 60);

    expect(await Cache.get<{ id: number; email: string }>("user:1")).toEqual({
      id: 1,
      email: "a@b.c",
    });
  });

  test("has and forget", async () => {
    expect(await Cache.has("k")).toBe(false);

    await Cache.put("k", "v");
    expect(await Cache.has("k")).toBe(true);

    await Cache.forget("k");
    expect(await Cache.has("k")).toBe(false);
    expect(await Cache.get("k")).toBeNull();
  });

  test("primitive values stay intact", async () => {
    await Cache.put("n", 42);
    await Cache.put("b", false);
    await Cache.put("s", "text");

    expect(await Cache.get<number>("n")).toBe(42);
    expect(await Cache.get<boolean>("b")).toBe(false);
    expect(await Cache.get<string>("s")).toBe("text");
  });

  test("remember only runs the loader once within the TTL", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { total: calls };
    };

    const first = await Cache.remember("stats", 60, loader);
    const second = await Cache.remember("stats", 60, loader);

    expect(first).toEqual({ total: 1 });
    expect(second).toEqual({ total: 1 });
    expect(calls).toBe(1);

    await Cache.forget("stats");
    expect(await Cache.remember("stats", 60, loader)).toEqual({ total: 2 });
  });

  test("remember does not cache null", async () => {
    let calls = 0;
    const loader = () => {
      calls += 1;
      return null;
    };

    await Cache.remember("empty", 60, loader);
    await Cache.remember("empty", 60, loader);

    expect(calls).toBe(2);
    expect(await Cache.has("empty")).toBe(false);
  });

  test("increment adds to the numeric value", async () => {
    expect(await Cache.increment("hits")).toBe(1);
    expect(await Cache.increment("hits", 2)).toBe(3);
    expect(await Cache.increment("hits")).toBe(4);
  });

  test("an invalid key is rejected", async () => {
    await expect(Cache.get("key with space")).rejects.toThrow(/Invalid cache key/);
    await expect(Cache.put("", 1)).rejects.toThrow(/Invalid cache key/);
  });

  test("Cache.use swaps the driver", async () => {
    const original = Cache.driver;
    const replacement = new MemoryCacheStore();

    Cache.use(replacement);
    await Cache.put("k", "v");
    expect(await replacement.get("k")).toBe(JSON.stringify("v"));

    Cache.use(original);
    expect(await Cache.get("k")).toBeNull();
  });
});

describe("cache on the home page", () => {
  test("GET / uses Cache.remember and still renders", async () => {
    const first = await ctx.app.request("/");
    const second = await ctx.app.request("/");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await Cache.has("home.stats")).toBe(true);
  });
});
