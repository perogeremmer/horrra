import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { Database } from "@horrra/core/Database/Database";
import { refreshTokens } from "@horrra/core/Auth/RefreshTokens";
import { createScheduler, defaultTasks } from "../../app/Scheduler/tasks";
import { loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

interface TokenPair {
  token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
}

async function register(email = "refresh@example.com", password = "secret-secret"): Promise<TokenPair> {
  const res = await ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({ name: "Refresh", email, password }),
  });

  expect(res.status).toBe(201);
  return ((await res.json()) as { data: TokenPair }).data;
}

async function refresh(refreshToken: string) {
  return ctx.app.request("/api/auth/refresh", {
    method: "POST",
    ...jsonRequest({ refresh_token: refreshToken }),
  });
}

describe("config", () => {
  test("access tokens are short lived and refresh tokens last longer", () => {
    const config = loadConfig({ APP_ENV: "test" });

    expect(config.jwtTtlSeconds).toBe(900);
    expect(config.refreshTtlSeconds).toBe(60 * 60 * 24 * 30);
    expect(config.rateLimitAuth).toBe(10);
    expect(config.rateLimitRefresh).toBe(30);
    expect(config.rateLimitUpload).toBe(30);
  });

  test("values are configurable", () => {
    const config = loadConfig({
      APP_ENV: "test",
      APP_JWT_TTL: "120",
      REFRESH_TTL: "600",
      RATE_LIMIT_AUTH: "5",
    });

    expect(config.jwtTtlSeconds).toBe(120);
    expect(config.refreshTtlSeconds).toBe(600);
    expect(config.rateLimitAuth).toBe(5);
  });
});

describe("login issues a pair", () => {
  test("register returns an access and a refresh token", async () => {
    const pair = await register();

    expect(pair.token.split(".")).toHaveLength(3);
    expect(pair.refresh_token.length).toBeGreaterThan(20);
    expect(pair.expires_in).toBe(ctx.config.jwtTtlSeconds);
    expect(pair.refresh_expires_in).toBe(ctx.config.refreshTtlSeconds);

    const rows = await Database.query<{ token_hash: string }>(
      "SELECT token_hash FROM refresh_tokens",
    );
    expect(rows).toHaveLength(1);
    // Only the hash is stored, never the raw token.
    expect(rows[0]?.token_hash).not.toBe(pair.refresh_token);
    expect(rows[0]?.token_hash).toHaveLength(64);
  });
});

describe("POST /api/auth/refresh", () => {
  test("rotates the token and returns a new pair", async () => {
    const pair = await register();

    const res = await refresh(pair.refresh_token);
    expect(res.status).toBe(200);

    const rotated = ((await res.json()) as { data: TokenPair }).data;
    expect(rotated.refresh_token).not.toBe(pair.refresh_token);
    expect(rotated.token).not.toBe(pair.token);

    const rows = await Database.query<{ revoked_at: string | null }>(
      "SELECT revoked_at FROM refresh_tokens ORDER BY id",
    );
    expect(rows[0]?.revoked_at).not.toBeNull();
    expect(rows[1]?.revoked_at).toBeNull();
  });

  test("reusing a rotated token revokes every session for the user", async () => {
    const pair = await register();
    const rotated = (await (await refresh(pair.refresh_token)).json()) as { data: TokenPair };

    const reuse = await refresh(pair.refresh_token);
    expect(reuse.status).toBe(401);
    const body = (await reuse.json()) as { error: { details: { code: string } } };
    expect(body.error.details.code).toBe("refresh_token_revoked");

    // The replacement is revoked too, because the reuse looks like a leak.
    const after = await refresh(rotated.data.refresh_token);
    expect(after.status).toBe(401);
  });

  test("rejects an unknown token", async () => {
    const res = await refresh("unknown-token-value-1234567890");

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { details: { code: string } } };
    expect(body.error.details.code).toBe("refresh_token_unknown");
  });

  test("rejects an expired token", async () => {
    const pair = await register();
    await Database.execute("UPDATE refresh_tokens SET expires_at = ? WHERE 1 = 1", [
      new Date(Date.now() - 1000).toISOString(),
    ]);

    const res = await refresh(pair.refresh_token);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { details: { code: string } } };
    expect(body.error.details.code).toBe("refresh_token_expired");
  });

  test("validates the payload", async () => {
    const res = await ctx.app.request("/api/auth/refresh", {
      method: "POST",
      ...jsonRequest({}),
    });

    expect(res.status).toBe(422);
  });

  test("is rate limited by its own scope", async () => {
    const limited = await createTestContext({ RATE_LIMIT_REFRESH: "1" });

    const first = await limited.app.request("/api/auth/refresh", {
      method: "POST",
      ...jsonRequest({ refresh_token: "unknown-token-value-1234567890" }),
    });
    expect(first.status).toBe(401);

    const second = await limited.app.request("/api/auth/refresh", {
      method: "POST",
      ...jsonRequest({ refresh_token: "unknown-token-value-1234567890" }),
    });
    expect(second.status).toBe(429);
  });
});

describe("logout", () => {
  test("revokes the given refresh token", async () => {
    const pair = await register();

    const res = await ctx.app.request("/api/auth/logout", {
      method: "POST",
      ...jsonRequest({ refresh_token: pair.refresh_token }, {
        authorization: `Bearer ${pair.token}`,
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { revoked: number } };
    expect(body.data.revoked).toBe(1);

    expect((await refresh(pair.refresh_token)).status).toBe(401);
  });

  test("all: true revokes every token for the user", async () => {
    const pair = await register();
    await refreshTokens.issue(1);

    const res = await ctx.app.request("/api/auth/logout", {
      method: "POST",
      ...jsonRequest({ all: true }, { authorization: `Bearer ${pair.token}` }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { revoked: number } };
    expect(body.data.revoked).toBe(2);
  });

  test("works without a body", async () => {
    const pair = await register();

    const res = await ctx.app.request("/api/auth/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${pair.token}` },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { logged_out: true, revoked: 0 } });
  });
});

describe("housekeeping", () => {
  test("refresh_tokens.prune removes expired and revoked rows", async () => {
    const pair = await register();
    await Database.execute("UPDATE refresh_tokens SET expires_at = ? WHERE token_hash = ?", [
      new Date(Date.now() - 1000).toISOString(),
      (await refreshTokens.find(pair.refresh_token))?.token_hash,
    ]);

    const task = defaultTasks().find((item) => item.name === "refresh_tokens.prune");
    expect(task).toBeDefined();

    const run = await createScheduler([task!]).run("0 * * * *");

    expect(run.failed).toBe(0);
    expect(await Database.query("SELECT id FROM refresh_tokens")).toHaveLength(0);
  });
});
