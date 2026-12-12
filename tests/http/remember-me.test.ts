import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { users } from "../../database/factories";
import { rememberTokens } from "@horrra/core/Auth/RememberTokens";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext({ SESSION_TTL: "60", REMEMBER_TTL: "2592000" });
});

function cookieValue(res: Response, name: string): string {
  return res.headers.getSetCookie?.().find((value) => value.includes(`${name}=`))?.split(";")[0] ?? "";
}

async function loginPage(): Promise<{ token: string; cookie: string }> {
  const res = await ctx.app.request("/login");
  const html = await res.text();

  return {
    token: /name="_token" value="([^"]+)"/.exec(html)?.[1] ?? "",
    cookie: cookieValue(res, "horrra_session"),
  };
}

async function login(remember: boolean, email = "budi@example.com") {
  const page = await loginPage();

  return ctx.app.request("/login", {
    method: "POST",
    headers: { cookie: page.cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      _token: page.token,
      email,
      password: "secret-secret",
      ...(remember ? { remember: "1" } : {}),
    }),
  });
}

describe("remember me", () => {
  test("login with remember sets a separate long lived cookie", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });

    const res = await login(true);
    expect(res.status).toBe(303);

    const raw = res.headers.getSetCookie?.().find((value) => value.includes("horrra_remember=")) ?? "";
    expect(raw).toContain("Horrra_remember".toLowerCase() + "=");
    expect(raw).toContain("Max-Age=2592000");
    expect(raw).toContain("HttpOnly");

    const rows = await ctx.db.query<{ selector: string }>("SELECT selector FROM remember_tokens");
    expect(rows).toHaveLength(1);
  });

  test("login without remember does not set the cookie", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });

    const res = await login(false);

    expect(res.headers.getSetCookie?.().some((value) => value.includes("horrra_remember="))).toBe(
      false,
    );
    expect(await ctx.db.query("SELECT id FROM remember_tokens")).toHaveLength(0);
  });

  test("the remember cookie re-creates the session after it expired", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });
    const loginRes = await login(true);
    const remember = cookieValue(loginRes, "horrra_remember");

    // Drop the session entirely, as if it expired.
    await ctx.db.run("DELETE FROM sessions");

    const dashboard = await ctx.app.request("/dashboard", {
      headers: { cookie: remember, host: "localhost" },
    });

    expect(dashboard.status).toBe(200);
    expect(await dashboard.text()).toContain("budi@example.com");

    // A new session was created from the remember cookie.
    expect(await ctx.db.query("SELECT id FROM sessions")).toHaveLength(1);
  });

  test("using the cookie rotates it, so an old value stops working", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });
    const loginRes = await login(true);
    const first = cookieValue(loginRes, "horrra_remember");

    await ctx.db.run("DELETE FROM sessions");
    const firstUse = await ctx.app.request("/dashboard", { headers: { cookie: first } });
    expect(firstUse.status).toBe(200);

    const rotated = cookieValue(firstUse, "horrra_remember");
    expect(rotated).not.toBe(first);

    // Replaying the original cookie now fails.
    await ctx.db.run("DELETE FROM sessions");
    const replay = await ctx.app.request("/dashboard", { headers: { cookie: first } });
    expect(replay.status).toBe(302);
    expect(replay.headers.get("location")).toContain("/login");

    // The rotated one still works.
    await ctx.db.run("DELETE FROM sessions");
    const second = await ctx.app.request("/dashboard", { headers: { cookie: rotated } });
    expect(second.status).toBe(200);
  });

  test("tampered validators are rejected and the row is dropped", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });
    const loginRes = await login(true);
    const raw = cookieValue(loginRes, "horrra_remember");
    // Hono percent-encodes the ":" separator, so decode before splitting.
    const decoded = decodeURIComponent(raw.split("=")[1] ?? "");
    const selector = decoded.split(":")[0] ?? "";

    await ctx.db.run("DELETE FROM sessions");
    const res = await ctx.app.request("/dashboard", {
      headers: { cookie: `horrra_remember=${selector}:forged-validator-value` },
    });

    expect(res.status).toBe(302);
    expect(await ctx.db.query("SELECT id FROM remember_tokens")).toHaveLength(0);
  });

  test("expired tokens are rejected", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });
    const loginRes = await login(true);
    const remember = cookieValue(loginRes, "horrra_remember");

    await ctx.db.run("UPDATE remember_tokens SET expires_at = ?", [
      new Date(Date.now() - 1000).toISOString(),
    ]);
    await ctx.db.run("DELETE FROM sessions");

    const res = await ctx.app.request("/dashboard", { headers: { cookie: remember } });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("/login");
    expect(await ctx.db.query("SELECT id FROM remember_tokens")).toHaveLength(0);
  });

  test("logout revokes the token and clears the cookie", async () => {
    await users().withPassword("secret-secret").createOne({ email: "budi@example.com" });
    const loginRes = await login(true);
    const remember = cookieValue(loginRes, "horrra_remember");
    const session = cookieValue(loginRes, "horrra_session");

    const dashboard = await ctx.app.request("/dashboard", { headers: { cookie: session } });
    const token = /name="_token" value="([^"]+)"/.exec(await dashboard.text())?.[1] ?? "";

    const res = await ctx.app.request("/logout", {
      method: "POST",
      headers: {
        cookie: `${session}; ${remember}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ _token: token }),
    });

    expect(res.status).toBe(303);
    expect(res.headers.getSetCookie?.().some((value) => value.startsWith("horrra_remember=;"))).toBe(
      true,
    );
    expect(await ctx.db.query("SELECT id FROM remember_tokens")).toHaveLength(0);
  });

  test("prune removes expired rows", async () => {
    const user = await users().createOne();
    await rememberTokens.issue(user.id);
    await ctx.db.run("UPDATE remember_tokens SET expires_at = ?", [
      new Date(Date.now() - 1000).toISOString(),
    ]);

    expect(await rememberTokens.prune()).toBe(1);
    expect(await ctx.db.query("SELECT id FROM remember_tokens")).toHaveLength(0);
  });
});
