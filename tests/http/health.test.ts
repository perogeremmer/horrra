import { describe, expect, test } from "bun:test";
import { createTestContext } from "../helpers";

/** Each test gets its own app because createApp re-wires the global facades. */
describe("health endpoint details", () => {
  test("production hides drivers and migration counts", async () => {
    const production = await createTestContext({
      APP_ENV: "production",
      APP_DEBUG: "0",
      APP_JWT_SECRET: "production-jwt-secret-long-enough",
      APP_KEY: "production-app-key-long-enough",
      APP_API_TOKEN: "production-api-token-long-enough",
      APP_AUTO_MIGRATE: "0",
    });

    const res = await production.app.request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "ok",
      time: expect.any(String),
      requestId: expect.any(String),
    });

    const ready = await production.app.request("/api/health/ready");
    expect(await ready.json()).toEqual({ status: "ok" });
  });

  test("debug in production keeps the detailed payload", async () => {
    const production = await createTestContext({
      APP_ENV: "production",
      APP_DEBUG: "1",
      APP_JWT_SECRET: "production-jwt-secret-long-enough",
      APP_KEY: "production-app-key-long-enough",
      APP_API_TOKEN: "production-api-token-long-enough",
      APP_AUTO_MIGRATE: "0",
    });

    const body = (await (
      await production.app.request("/api/health")
    ).json()) as { checks: Record<string, unknown> };

    expect(body.checks.database).toBeDefined();
  });

  test("returns 503 when the database is broken", async () => {
    const broken = await createTestContext();
    broken.db.close();

    const res = await broken.app.request("/api/health");
    const body = (await res.json()) as {
      status: string;
      checks: { database: { ok: boolean; error?: string } };
    };

    expect(res.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.checks.database.ok).toBe(false);
    expect(body.checks.database.error).toBeTruthy();

    const ready = await broken.app.request("/api/health/ready");
    expect(ready.status).toBe(503);
  });

  test("reports pending migrations in the detail", async () => {
    const pending = await createTestContext();
    // Drop one applied record so the registry reports it as pending again.
    await pending.db.run("DELETE FROM migrations WHERE name = (SELECT name FROM migrations ORDER BY name DESC LIMIT 1)");

    const body = (await (await pending.app.request("/api/health")).json()) as {
      checks: { database: { detail: { migrationsPending: number } } };
    };

    expect(body.checks.database.detail.migrationsPending).toBe(1);
  });
});
