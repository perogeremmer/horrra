import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { Database } from "@horrra/core/Database/Database";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM sessions");
});

interface AuthBody {
  data: { user: { id: number; email: string }; token: string };
}

function sessionCookieFrom(res: Response): string | undefined {
  const cookies = res.headers.getSetCookie?.() ?? [];
  const raw = cookies.find((cookie) => cookie.startsWith(`${ctx.config.sessionCookie}=`));
  if (!raw) return undefined;
  return raw.split(";")[0];
}

async function login(email = "rina@example.com", password = "secret-secret") {
  await ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({ name: "Rina", email, password }),
  });

  const res = await ctx.app.request("/api/auth/login", {
    method: "POST",
    ...jsonRequest({ email, password }),
  });

  return { res, cookie: sessionCookieFrom(res), body: (await res.json()) as AuthBody };
}

describe("session cookie", () => {
  test("login creates a session in the store + an HttpOnly cookie", async () => {
    const { res, cookie, body } = await login();

    expect(res.status).toBe(200);
    expect(cookie).toBeDefined();

    const raw = res.headers.getSetCookie?.().find((value) => value.includes("HttpOnly")) ?? "";
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
    expect(raw).toContain("Path=/");

    const id = cookie?.split("=")[1] ?? "";
    const row = await Database.first<{ payload: string }>(
      "SELECT payload FROM sessions WHERE id = ?",
      [id],
    );
    expect(row?.payload).toContain(String(body.data.user.id));
  });

  test("the cookie alone is enough for /api/auth/session", async () => {
    const { cookie, body } = await login();

    const res = await ctx.app.request("/api/auth/session", {
      headers: { cookie: cookie! },
    });

    expect(res.status).toBe(200);
    const payload = (await res.json()) as { data: { user: { email: string } } };
    expect(payload.data.user.email).toBe(body.data.user.email);
  });

  test("without a cookie it is rejected with 401", async () => {
    const res = await ctx.app.request("/api/auth/session");

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("session_missing");
  });

  test("a cookie with an unknown id is rejected", async () => {
    const res = await ctx.app.request("/api/auth/session", {
      headers: { cookie: `${ctx.config.sessionCookie}=${"z".repeat(43)}` },
    });

    expect(res.status).toBe(401);
  });

  test("the next login regenerates the session id (anti fixation)", async () => {
    const first = await login();

    const second = await ctx.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "rina@example.com", password: "secret-secret" }),
      headers: { cookie: first.cookie! },
    });

    const secondCookie = sessionCookieFrom(second);
    expect(secondCookie).toBeDefined();
    expect(secondCookie).not.toBe(first.cookie);

    const oldId = first.cookie?.split("=")[1] ?? "";
    expect(await Database.first("SELECT id FROM sessions WHERE id = ?", [oldId])).toBeNull();
  });

  test("logout empties the session and replaces the cookie", async () => {
    const { cookie, body } = await login();
    const oldId = cookie?.split("=")[1] ?? "";

    const res = await ctx.app.request("/api/auth/logout", {
      method: "POST",
      headers: {
        authorization: `Bearer ${body.data.token}`,
        cookie: cookie!,
      },
    });

    expect(res.status).toBe(200);
    expect(await Database.first("SELECT id FROM sessions WHERE id = ?", [oldId])).toBeNull();

    const newCookie = sessionCookieFrom(res);
    expect(newCookie).toBeDefined();
    expect(newCookie).not.toBe(cookie);

    const payload = await Database.first<{ payload: string }>(
      "SELECT payload FROM sessions WHERE id = ?",
      [newCookie?.split("=")[1] ?? ""],
    );
    expect(payload?.payload).not.toContain("user_id");
  });

  test("a request without a session creates no new row", async () => {
    const before = await Database.query("SELECT id FROM sessions");
    await ctx.app.request("/api/health");
    const after = await Database.query("SELECT id FROM sessions");

    expect(after.length).toBe(before.length);
  });
});
