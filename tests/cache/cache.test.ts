import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Cache } from "../../app/Cache/Cache";
import { MemoryCacheStore } from "../../app/Cache/drivers/MemoryCacheStore";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("MemoryCacheStore", () => {
  test("menyimpan nilai dengan TTL", async () => {
    let clock = 1_000_000;
    const store = new MemoryCacheStore(() => clock);

    await store.set("a", "satu", 10);
    expect(await store.get("a")).toBe("satu");

    clock += 9_000;
    expect(await store.get("a")).toBe("satu");

    clock += 2_000;
    expect(await store.get("a")).toBeNull();
    expect(store.size).toBe(0); // entri kedaluwarsa dibersihkan saat dibaca
  });

  test("delete dan clear", async () => {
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
  test("put/get menyimpan object sebagai JSON", async () => {
    await Cache.put("user:1", { id: 1, email: "a@b.c" }, 60);

    expect(await Cache.get<{ id: number; email: string }>("user:1")).toEqual({
      id: 1,
      email: "a@b.c",
    });
  });

  test("has dan forget", async () => {
    expect(await Cache.has("k")).toBe(false);

    await Cache.put("k", "v");
    expect(await Cache.has("k")).toBe(true);

    await Cache.forget("k");
    expect(await Cache.has("k")).toBe(false);
    expect(await Cache.get("k")).toBeNull();
  });

  test("nilai primitif tetap utuh", async () => {
    await Cache.put("n", 42);
    await Cache.put("b", false);
    await Cache.put("s", "teks");

    expect(await Cache.get<number>("n")).toBe(42);
    expect(await Cache.get<boolean>("b")).toBe(false);
    expect(await Cache.get<string>("s")).toBe("teks");
  });

  test("remember hanya menghitung sekali selama TTL", async () => {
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

  test("remember tidak menyimpan null", async () => {
    let calls = 0;
    const loader = () => {
      calls += 1;
      return null;
    };

    await Cache.remember("kosong", 60, loader);
    await Cache.remember("kosong", 60, loader);

    expect(calls).toBe(2);
    expect(await Cache.has("kosong")).toBe(false);
  });

  test("increment menambah nilai numerik", async () => {
    expect(await Cache.increment("hits")).toBe(1);
    expect(await Cache.increment("hits", 2)).toBe(3);
    expect(await Cache.increment("hits")).toBe(4);
  });

  test("key tidak valid ditolak", async () => {
    await expect(Cache.get("key dengan spasi")).rejects.toThrow(/tidak valid/);
    await expect(Cache.put("", 1)).rejects.toThrow(/tidak valid/);
  });

  test("Cache.use mengganti driver", async () => {
    const original = Cache.driver;
    const replacement = new MemoryCacheStore();

    Cache.use(replacement);
    await Cache.put("k", "v");
    expect(await replacement.get("k")).toBe(JSON.stringify("v"));

    Cache.use(original);
    expect(await Cache.get("k")).toBeNull();
  });
});

describe("cache di halaman depan", () => {
  test("GET / memakai Cache.remember dan tetap merender", async () => {
    const first = await ctx.app.request("/");
    const second = await ctx.app.request("/");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await Cache.has("home.stats")).toBe(true);
  });
});
