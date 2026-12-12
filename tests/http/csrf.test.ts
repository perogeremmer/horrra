import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import {
  CSRF_FIELD,
  CSRF_HEADER,
  CSRF_SESSION_KEY,
  csrfToken,
  verifyCsrf,
} from "@horrra/core/Http/Csrf";
import { forgetCookie, readCookie, writeCookie } from "@horrra/core/Http/cookies";
import {
  redirectBack,
  redirectRoute,
  redirectTo,
  redirectWith,
  safeRedirectPath,
} from "@horrra/core/Http/redirect";
import { loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

/** Test routes are mounted on the real app, so global middleware applies too. */
function mountWebRoutes() {
  ctx.app.get("/form", (c) => c.json({ token: csrfToken(c) }));
  ctx.app.post("/submit", (c) => c.json({ ok: true }));
  return ctx.app;
}

function cookieFrom(res: Response): string | undefined {
  const raw = res.headers.getSetCookie?.() ?? [];
  const found = raw.find((value) => value.startsWith(`${ctx.config.sessionCookie}=`));
  return found?.split(";")[0];
}

describe("csrfToken", () => {
  test("is stable within one session", async () => {
    const app = mountWebRoutes();

    const firstRes = await app.request("/form");
    const { token } = (await firstRes.json()) as { token: string };
    const cookie = cookieFrom(firstRes);

    expect(token.length).toBeGreaterThan(20);

    const second = await app.request("/form", { headers: { cookie: cookie! } });
    expect(((await second.json()) as { token: string }).token).toBe(token);
  });

  test("is stored in the session", async () => {
    const app = mountWebRoutes();
    const res = await app.request("/form");
    const id = cookieFrom(res)?.split("=")[1] ?? "";

    const row = await ctx.db.query<{ payload: string }>(
      "SELECT payload FROM sessions WHERE id = ?",
      [id],
    );
    expect(row[0]?.payload).toContain(CSRF_SESSION_KEY);
  });
});

describe("csrfProtection", () => {
  test("GET does not need a token", async () => {
    const res = await mountWebRoutes().request("/form");

    expect(res.status).toBe(200);
  });

  test("POST without a token is rejected with 403", async () => {
    const res = await mountWebRoutes().request("/submit", { method: "POST" });

    // Web routes answer HTML, /api routes answer JSON with the same code.
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("CSRF");
  });

  test("POST with the x-csrf-token header is accepted", async () => {
    const app = mountWebRoutes();
    const formRes = await app.request("/form");
    const { token } = (await formRes.json()) as { token: string };

    const res = await app.request("/submit", {
      method: "POST",
      headers: { cookie: cookieFrom(formRes)!, [CSRF_HEADER]: token },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("POST with the _token field in the form is accepted", async () => {
    const app = mountWebRoutes();
    const formRes = await app.request("/form");
    const { token } = (await formRes.json()) as { token: string };

    const res = await app.request("/submit", {
      method: "POST",
      headers: {
        cookie: cookieFrom(formRes)!,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ [CSRF_FIELD]: token }),
    });

    expect(res.status).toBe(200);
  });

  test("POST with the _token field in JSON is accepted", async () => {
    const app = mountWebRoutes();
    const formRes = await app.request("/form");
    const { token } = (await formRes.json()) as { token: string };

    const res = await app.request("/submit", {
      method: "POST",
      headers: { cookie: cookieFrom(formRes)!, "content-type": "application/json" },
      body: JSON.stringify({ [CSRF_FIELD]: token }),
    });

    expect(res.status).toBe(200);
  });

  test("a wrong token or a missing session is rejected with 403", async () => {
    const app = mountWebRoutes();

    const wrong = await app.request("/submit", {
      method: "POST",
      headers: { [CSRF_HEADER]: "bogus-token" },
    });
    expect(wrong.status).toBe(403);

    const noSession = await app.request("/submit", {
      method: "POST",
      headers: { cookie: `${ctx.config.sessionCookie}=${"a".repeat(43)}` },
    });
    expect(noSession.status).toBe(403);
  });

  test("/api/* is exempt because it uses JWT/token", async () => {
    ctx.app.post("/api/anything", (c) => c.json({ ok: true }));

    const res = await ctx.app.request("/api/anything", { method: "POST" });

    expect(res.status).toBe(200);
  });

  test("verifyCsrf can be called manually from a controller", async () => {
    ctx.app.get("/token", (c) => c.json({ token: csrfToken(c) }));
    ctx.app.post("/manual", async (c) => {
      await verifyCsrf(c);
      return c.json({ ok: true });
    });

    const tokenRes = await ctx.app.request("/token");
    const { token } = (await tokenRes.json()) as { token: string };

    const res = await ctx.app.request("/manual", {
      method: "POST",
      headers: { cookie: cookieFrom(tokenRes)!, [CSRF_HEADER]: token },
    });

    expect(res.status).toBe(200);
  });
});

describe("cookie helpers", () => {
  test("write/read/forget with secure defaults", async () => {
    ctx.app.get("/set", (c) => {
      writeCookie(c, ctx.config, "theme", "dark", { maxAge: 60 });
      return c.json({ ok: true });
    });
    ctx.app.get("/get", (c) => c.json({ theme: readCookie(c, "theme") ?? null }));
    ctx.app.get("/forget", (c) => {
      forgetCookie(c, ctx.config, "theme");
      return c.json({ ok: true });
    });

    const setRes = await ctx.app.request("/set");
    const raw = setRes.headers.getSetCookie?.().find((value) => value.startsWith("theme=")) ?? "";
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
    expect(raw).toContain("Path=/");
    expect(raw).not.toContain("Secure"); // development

    const got = await ctx.app.request("/get", { headers: { cookie: "theme=dark" } });
    expect(await got.json()).toEqual({ theme: "dark" });

    const forget = await ctx.app.request("/forget");
    expect(forget.headers.getSetCookie?.().some((value) => value.startsWith("theme="))).toBe(true);
  });

  test("Secure is enabled in production", async () => {
    const production = loadConfig({
      APP_ENV: "production",
      APP_JWT_SECRET: "long-production-secret-value-here",
      APP_KEY: "long-production-app-key-value-here",
      APP_API_TOKEN: "long-production-api-token-value-here",
    });
    ctx.app.get("/set-secure", (c) => {
      writeCookie(c, production, "theme", "dark");
      return c.json({ ok: true });
    });

    const res = await ctx.app.request("/set-secure");
    const raw = res.headers.getSetCookie?.().find((value) => value.startsWith("theme=")) ?? "";
    expect(raw).toContain("Secure");
  });
});

describe("redirect helpers", () => {
  test("redirectTo and redirectRoute", async () => {
    ctx.app.get("/to", (c) => redirectTo(c, "/users", 303));
    ctx.app.get("/named", (c) => redirectRoute(c, "users.index"));

    const to = await ctx.app.request("/to");
    expect(to.status).toBe(303);
    expect(to.headers.get("location")).toBe("/users");

    const named = await ctx.app.request("/named");
    expect(named.headers.get("location")).toBe("/users");
  });

  test("redirectBack only allows the same host", async () => {
    ctx.app.get("/back", (c) => redirectBack(c, "/fallback"));

    const sameHost = await ctx.app.request("/back", {
      headers: { referer: "http://localhost/users?page=2", host: "localhost" },
    });
    expect(sameHost.headers.get("location")).toBe("/users?page=2");

    const foreign = await ctx.app.request("/back", {
      headers: { referer: "https://evil.example/steal", host: "localhost" },
    });
    expect(foreign.headers.get("location")).toBe("/fallback");

    const none = await ctx.app.request("/back");
    expect(none.headers.get("location")).toBe("/fallback");
  });

  test("safeRedirectPath drops a foreign host", () => {
    expect(safeRedirectPath("/users?page=2")).toBe("/users?page=2");
    // Absolute and protocol relative targets are refused, not rewritten.
    expect(safeRedirectPath("https://evil.example/x")).toBe("/");
    expect(safeRedirectPath("//evil.example/x")).toBe("/");
    expect(safeRedirectPath(null)).toBe("/");
    expect(safeRedirectPath("")).toBe("/");
  });

  test("redirectWith flashes data into the session", async () => {
    ctx.app.get("/flash", (c) =>
      redirectWith(c, "/target", { status: "Saved", errors: { name: ["required"] } }),
    );

    const res = await ctx.app.request("/flash");
    const id = cookieFrom(res)?.split("=")[1] ?? "";
    const row = await ctx.db.query<{ payload: string }>(
      "SELECT payload FROM sessions WHERE id = ?",
      [id],
    );

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/target");
    expect(row[0]?.payload).toContain("Saved");
  });
});

describe("home page", () => {
  test("the csrf-token meta is filled", async () => {
    const res = await ctx.app.request("/");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toMatch(/name="csrf-token" content="[A-Za-z0-9_-]{20,}"/);
  });
});
