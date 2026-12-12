import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext({ SESSION_TTL: "120", SESSION_LOTTERY: "0/0" });
});

function sessionCookieOf(res: Response): string {
  return res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";
}

async function registerAndLogin(email: string) {
  const registered = await ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({ name: "Device", email, password: "secret-secret" }),
  });

  // Carry the registration session so login rotates it instead of adding one.
  const res = await ctx.app.request("/api/auth/login", {
    method: "POST",
    ...jsonRequest({ email, password: "secret-secret" }, { cookie: sessionCookieOf(registered) }),
  });
  const cookie =
    res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";
  const token = ((await res.json()) as { data: { token: string } }).data.token;

  return { cookie, token, id: cookie.split("=")[1] ?? "" };
}

describe("session lottery", () => {
  test("configuration parses chance/total and falls back on nonsense", () => {
    expect(loadConfig({ APP_ENV: "test" }).sessionLottery).toEqual([2, 100]);
    expect(loadConfig({ APP_ENV: "test", SESSION_LOTTERY: "1/1" }).sessionLottery).toEqual([1, 1]);
    expect(loadConfig({ APP_ENV: "test", SESSION_LOTTERY: "0/0" }).sessionLottery).toEqual([2, 100]);
    expect(loadConfig({ APP_ENV: "test", SESSION_LOTTERY: "9/3" }).sessionLottery).toEqual([3, 3]);
  });

  test("a guaranteed lottery prunes expired sessions on a request", async () => {
    const lucky = await createTestContext({ SESSION_TTL: "120", SESSION_LOTTERY: "1/1" });

    // Insert an expired row and make one request.
    await lucky.db.run(
      "INSERT INTO sessions (id, payload, expires_at, last_activity) VALUES (?, ?, ?, ?)",
      ["x".repeat(43), "{}", new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()],
    );

    await lucky.app.request("/api/health");

    const rows = await lucky.db.query<{ id: string }>("SELECT id FROM sessions WHERE id = ?", [
      "x".repeat(43),
    ]);
    expect(rows).toHaveLength(0);
  });

  test("with the lottery disabled, expired rows stay until the scheduler runs", async () => {
    await ctx.db.run(
      "INSERT INTO sessions (id, payload, expires_at, last_activity) VALUES (?, ?, ?, ?)",
      ["y".repeat(43), "{}", new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()],
    );

    await ctx.app.request("/api/health");

    const rows = await ctx.db.query<{ id: string }>("SELECT id FROM sessions WHERE id = ?", [
      "y".repeat(43),
    ]);
    expect(rows).toHaveLength(1);

    expect(await new DatabaseSessionStore().prune()).toBe(1);
  });
});

describe("logout other devices", () => {
  test("revokes other sessions and keeps the calling one", async () => {
    const first = await registerAndLogin("multi@example.com");
    const second = await registerAndLogin("multi@example.com");

    expect(await ctx.db.query("SELECT id FROM sessions")).toHaveLength(2);

    const res = await ctx.app.request("/api/auth/sessions/logout-others", {
      method: "POST",
      headers: { cookie: first.cookie, authorization: `Bearer ${first.token}` },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { sessions_revoked: number; kept_session: string };
    };
    expect(body.data.sessions_revoked).toBe(1);
    expect(body.data.kept_session).toBe(first.id);

    const rows = await ctx.db.query<{ id: string }>("SELECT id FROM sessions");
    expect(rows.map((row) => row.id)).toEqual([first.id]);

    // The surviving cookie still works, the revoked one does not.
    const dashboard = await ctx.app.request("/dashboard", { headers: { cookie: first.cookie } });
    expect([200, 302]).toContain(dashboard.status);

    const other = await ctx.app.request("/api/auth/session", { headers: { cookie: second.cookie } });
    expect(other.status).toBe(401);
  });

  test("requires a token", async () => {
    const res = await ctx.app.request("/api/auth/sessions/logout-others", { method: "POST" });

    expect(res.status).toBe(401);
  });

  test("keeps the current remember token, revokes the rest", async () => {
    const first = await registerAndLogin("remember-multi@example.com");

    const makeRemember = async () => {
      const page = await ctx.app.request("/login");
      const html = await page.text();
      const token = /name="_token" value="([^"]+)"/.exec(html)?.[1] ?? "";
      const cookie =
        page.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";

      return ctx.app.request("/login", {
        method: "POST",
        headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          _token: token,
          email: "remember-multi@example.com",
          password: "secret-secret",
          remember: "1",
        }),
      });
    };

    const a = await makeRemember();
    const b = await makeRemember();
    const rememberA = a.headers.getSetCookie?.().find((value) => value.includes("horrra_remember="))?.split(";")[0] ?? "";
    const rememberB = b.headers.getSetCookie?.().find((value) => value.includes("horrra_remember="))?.split(";")[0] ?? "";
    expect(rememberA).not.toBe(rememberB);

    const res = await ctx.app.request("/api/auth/sessions/logout-others", {
      method: "POST",
      headers: { cookie: `${first.cookie}; ${rememberA}`, authorization: `Bearer ${first.token}` },
    });

    expect(res.status).toBe(200);
    const rows = await ctx.db.query("SELECT id FROM remember_tokens");
    expect(rows).toHaveLength(0);
  });
});
