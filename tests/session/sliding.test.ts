import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { Database } from "../../app/Database/Database";
import { Session } from "../../app/Session/Session";
import { MemorySessionStore } from "../../app/Session/drivers/MemorySessionStore";
import { loadConfig } from "../../app/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext({ SESSION_TTL: "120", SESSION_SLIDING: "1" });
});

async function registerAndLogin(): Promise<{ cookie: string; id: string }> {
  await ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({ name: "Slide", email: "slide@example.com", password: "secret-secret" }),
  });

  const res = await ctx.app.request("/api/auth/login", {
    method: "POST",
    ...jsonRequest({ email: "slide@example.com", password: "secret-secret" }),
  });

  const raw = res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="));
  const cookie = raw?.split(";")[0] ?? "";
  return { cookie, id: cookie.split("=")[1] ?? "" };
}

async function expiresAt(id: string): Promise<string> {
  const row = await Database.first<{ expires_at: string }>(
    "SELECT expires_at FROM sessions WHERE id = ?",
    [id],
  );
  return row?.expires_at ?? "";
}

describe("Session.touch", () => {
  test("marks the session dirty so save extends the expiry", async () => {
    let clock = 1_000_000;
    const store = new MemorySessionStore(() => clock);
    const { session } = await Session.start(store, { ttlSeconds: 60, now: () => clock });

    session.set("user_id", 1);
    const id = session.getId();
    await session.save();

    expect(session.isDirty()).toBe(false);

    clock += 30_000;
    session.touch();
    expect(session.isDirty()).toBe(true);

    await session.save();

    const loaded = await Session.start(store, { id, ttlSeconds: 60, now: () => clock });
    expect(loaded.existing).toBe(true);
  });
});

describe("sliding expiration", () => {
  test("an existing session is extended on every request", async () => {
    const { cookie, id } = await registerAndLogin();
    const before = await expiresAt(id);

    // Simulate a session that is about to expire.
    await Database.execute("UPDATE sessions SET expires_at = ? WHERE id = ?", [
      new Date(Date.now() + 5_000).toISOString(),
      id,
    ]);
    const nearExpiry = await expiresAt(id);

    const res = await ctx.app.request("/api/health", { headers: { cookie } });
    expect(res.status).toBe(200);

    const after = await expiresAt(id);
    expect(after > nearExpiry).toBe(true);
    expect(after > before).toBe(true);
  });

  test("the cookie is refreshed so the browser keeps it", async () => {
    const { cookie } = await registerAndLogin();

    const res = await ctx.app.request("/api/health", { headers: { cookie } });
    const refreshed = res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="));

    expect(refreshed).toBeDefined();
    expect(refreshed).toContain("Max-Age=120");
  });

  test("SESSION_SLIDING=0 keeps the original expiry", async () => {
    const fixed = await createTestContext({ SESSION_TTL: "120", SESSION_SLIDING: "0" });

    await fixed.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Fixed", email: "fixed@example.com", password: "secret-secret" }),
    });
    const loginRes = await fixed.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "fixed@example.com", password: "secret-secret" }),
    });
    const cookie =
      loginRes.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";
    const id = cookie.split("=")[1] ?? "";

    const pinned = new Date(Date.now() + 5_000).toISOString();
    await Database.execute("UPDATE sessions SET expires_at = ? WHERE id = ?", [pinned, id]);

    const res = await fixed.app.request("/api/health", { headers: { cookie } });
    expect(res.status).toBe(200);

    const row = await Database.first<{ expires_at: string }>(
      "SELECT expires_at FROM sessions WHERE id = ?",
      [id],
    );
    expect(row?.expires_at).toBe(pinned);
    expect(res.headers.getSetCookie?.().some((value) => value.includes("horrra_session="))).toBe(
      false,
    );
  });

  test("a brand new session is not touched before anything is stored", async () => {
    const res = await ctx.app.request("/api/health");
    const cookie = res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="));

    expect(cookie).toBeUndefined();
    expect(await Database.query("SELECT id FROM sessions")).toHaveLength(0);
  });

  test("configuration parses sliding and the two day example", () => {
    const config = loadConfig({ APP_ENV: "test", SESSION_TTL: "172800", SESSION_SLIDING: "1" });

    expect(config.sessionSliding).toBe(true);
    expect(config.sessionTtlSeconds).toBe(172800);
    expect(loadConfig({ APP_ENV: "test", SESSION_SLIDING: "0" }).sessionSliding).toBe(false);
  });
});
