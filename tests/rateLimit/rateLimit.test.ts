import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { MemoryRateLimitStore } from "@horrra/core/RateLimit/drivers/MemoryRateLimitStore";
import { DatabaseRateLimitStore } from "@horrra/core/RateLimit/drivers/DatabaseRateLimitStore";
import { RateLimiter } from "@horrra/core/RateLimit/RateLimiter";
import { Database } from "@horrra/core/Database/Database";
import type { RateLimitStore } from "@horrra/core/RateLimit/types";
import { rateLimit } from "@horrra/core/Http/Middleware/rateLimit";
import { Hono } from "hono";
import type { AppEnv } from "@horrra/core/Http/context";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("MemoryRateLimitStore", () => {
  test("counts hits within one window and resets after expiry", async () => {
    let clock = 1_000_000;
    const store = new MemoryRateLimitStore(() => clock);

    expect(await store.hit("k", 60)).toMatchObject({ count: 1 });
    expect(await store.hit("k", 60)).toMatchObject({ count: 2 });
    expect(await store.hit("other", 60)).toMatchObject({ count: 1 });

    const hit = await store.hit("k", 60);
    expect(hit.count).toBe(3);
    expect(hit.resetAt.getTime()).toBe(1_060_000);

    clock += 60_001;
    expect(await store.hit("k", 60)).toMatchObject({ count: 1 });
  });

  test("prune clears expired windows", async () => {
    let clock = 2_000_000;
    const store = new MemoryRateLimitStore(() => clock);

    await store.hit("a", 10);
    await store.hit("b", 10);
    expect(store.size).toBe(2);

    clock += 11_000;
    expect(store.prune()).toBe(2);
    expect(store.size).toBe(0);
  });
});

describe("DatabaseRateLimitStore", () => {
  test("upsert increments the count and resets the window", async () => {
    let clock = 3_000_000;
    const store = new DatabaseRateLimitStore(() => clock);

    expect((await store.hit("scope:ip:1.2.3.4", 60)).count).toBe(1);
    expect((await store.hit("scope:ip:1.2.3.4", 60)).count).toBe(2);
    expect((await store.hit("scope:ip:1.2.3.4", 60)).count).toBe(3);

    const rows = await Database.query<{ hits: number }>("SELECT hits FROM rate_limits");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.hits).toBe(3);

    clock += 61_000;
    const reset = await store.hit("scope:ip:1.2.3.4", 60);
    expect(reset.count).toBe(1);
    expect(reset.resetAt.getTime()).toBe(clock + 60_000);
  });

  test("different keys have their own counts", async () => {
    const store = new DatabaseRateLimitStore();

    await store.hit("a", 60);
    await store.hit("a", 60);
    expect((await store.hit("b", 60)).count).toBe(1);
    expect((await store.hit("a", 60)).count).toBe(3);
  });

  test("prune removes expired windows", async () => {
    let clock = 4_000_000;
    const store = new DatabaseRateLimitStore(() => clock);

    await store.hit("a", 10);
    await store.hit("b", 10);
    clock += 11_000;

    expect(await store.prune()).toBe(2);
    expect(await Database.query("SELECT key FROM rate_limits")).toHaveLength(0);
  });

  test("rejects an invalid key", async () => {
    const store = new DatabaseRateLimitStore();

    await expect(store.hit("key with space", 60)).rejects.toThrow(/Invalid rate limit key/);
    await expect(store.hit("x".repeat(201), 60)).rejects.toThrow(/Invalid rate limit key/);
  });
});

describe("RateLimiter", () => {
  test("computes remaining and allowed", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = new RateLimiter(store);

    expect(await limiter.attempt("k", 3, 60)).toMatchObject({
      allowed: true,
      remaining: 2,
      count: 1,
      limit: 3,
    });
    expect(await limiter.attempt("k", 3, 60)).toMatchObject({ allowed: true, remaining: 1 });

    const third = await limiter.attempt("k", 3, 60);
    expect(third).toMatchObject({ allowed: true, remaining: 0 });

    expect(await limiter.attempt("k", 3, 60)).toMatchObject({ allowed: false, remaining: 0 });
  });

  test("validates the limit and window", async () => {
    const limiter = new RateLimiter(new MemoryRateLimitStore());

    await expect(limiter.attempt("k", 0, 60)).rejects.toThrow(/Invalid rate limit value/);
    await expect(limiter.attempt("k", 1, 0)).rejects.toThrow(/Invalid rate limit window/);
  });
});

describe("middleware rateLimit", () => {
  test("429 once the limit is exceeded, with headers and Retry-After", async () => {
    const small = await createTestContext({ RATE_LIMIT_AUTH: "2", RATE_LIMIT_WINDOW: "60" });
    const body = { email: "missing@example.com", password: "anything-goes" };

    const first = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body),
    });
    expect(first.status).toBe(401);
    expect(first.headers.get("x-ratelimit-limit")).toBe("2");
    expect(first.headers.get("x-ratelimit-remaining")).toBe("1");
    expect(Number(first.headers.get("x-ratelimit-reset"))).toBeGreaterThan(0);

    const second = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body),
    });
    expect(second.status).toBe(401);
    expect(second.headers.get("x-ratelimit-remaining")).toBe("0");

    const third = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body),
    });
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBeDefined();

    const payload = (await third.json()) as {
      error: { code: string; retry_after: number };
    };
    expect(payload.error.code).toBe("rate_limited");
    expect(payload.error.retry_after).toBeGreaterThan(0);
  });

  test("the limit is counted per IP", async () => {
    const small = await createTestContext({ RATE_LIMIT_AUTH: "1" });
    const body = { email: "missing@example.com", password: "x" };

    const fromA = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body, { "cf-connecting-ip": "10.0.0.1" }),
    });
    expect(fromA.status).toBe(401);

    const againA = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body, { "cf-connecting-ip": "10.0.0.1" }),
    });
    expect(againA.status).toBe(429);

    const fromB = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest(body, { "cf-connecting-ip": "10.0.0.2" }),
    });
    expect(fromB.status).toBe(401);
  });

  test("the auth and uploads scopes do not affect each other", async () => {
    const small = await createTestContext({ RATE_LIMIT_AUTH: "1" });

    await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "x@example.com", password: "x" }),
    });
    const blocked = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "x@example.com", password: "x" }),
    });
    expect(blocked.status).toBe(429);

    // other protected endpoints (legacy API token) are not blocked
    const users = await small.app.request("/api/users", { headers: small.authHeaders });
    expect(users.status).toBe(200);
  });

  test("a failing store still lets the request through (fail open)", async () => {
    const broken: RateLimitStore = {
      name: "broken",
      async hit() {
        throw new Error("cache down");
      },
    };

    const app = new Hono<AppEnv>();
    app.use(
      rateLimit({
        config: ctx.config,
        db: ctx.db,
        queue: ctx.queue,
        sessionStore: ctx.sessionStore,
        storage: ctx.storage,
        rateLimitStore: broken,
        cache: ctx.cacheStore,
        mail: ctx.mail,
        log: ctx.log,
      }),
    );
    app.get("/anything", (c) => c.json({ ok: true }));

    const res = await app.request("/anything");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
