import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import {
  CSRF_FIELD,
  CSRF_HEADER,
  CSRF_SESSION_KEY,
  csrfToken,
  verifyCsrf,
} from "../../app/Http/Csrf";
import { forgetCookie, readCookie, writeCookie } from "../../app/Http/cookies";
import {
  redirectBack,
  redirectRoute,
  redirectTo,
  redirectWith,
  safeRedirectPath,
} from "../../app/Http/redirect";
import { loadConfig } from "../../app/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

/** Route uji dipasang di app sungguhan, jadi middleware global ikut berlaku. */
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
  test("stabil dalam satu session", async () => {
    const app = mountWebRoutes();

    const firstRes = await app.request("/form");
    const { token } = (await firstRes.json()) as { token: string };
    const cookie = cookieFrom(firstRes);

    expect(token.length).toBeGreaterThan(20);

    const second = await app.request("/form", { headers: { cookie: cookie! } });
    expect(((await second.json()) as { token: string }).token).toBe(token);
  });

  test("disimpan di session", async () => {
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
  test("GET tidak butuh token", async () => {
    const res = await mountWebRoutes().request("/form");

    expect(res.status).toBe(200);
  });

  test("POST tanpa token ditolak 403", async () => {
    const res = await mountWebRoutes().request("/submit", { method: "POST" });

    // Route web menjawab HTML, route /api menjawab JSON dengan code yang sama.
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("CSRF");
  });

  test("POST dengan header x-csrf-token diterima", async () => {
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

  test("POST dengan field _token di form diterima", async () => {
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

  test("POST dengan field _token di JSON diterima", async () => {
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

  test("token salah atau tanpa session ditolak 403", async () => {
    const app = mountWebRoutes();

    const wrong = await app.request("/submit", {
      method: "POST",
      headers: { [CSRF_HEADER]: "token-ngawur" },
    });
    expect(wrong.status).toBe(403);

    const noSession = await app.request("/submit", {
      method: "POST",
      headers: { cookie: `${ctx.config.sessionCookie}=${"a".repeat(43)}` },
    });
    expect(noSession.status).toBe(403);
  });

  test("/api/* dikecualikan karena memakai JWT/token", async () => {
    ctx.app.post("/api/apa-saja", (c) => c.json({ ok: true }));

    const res = await ctx.app.request("/api/apa-saja", { method: "POST" });

    expect(res.status).toBe(200);
  });

  test("verifyCsrf bisa dipanggil manual dari controller", async () => {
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
  test("write/read/forget dengan default aman", async () => {
    ctx.app.get("/set", (c) => {
      writeCookie(c, ctx.config, "tema", "gelap", { maxAge: 60 });
      return c.json({ ok: true });
    });
    ctx.app.get("/get", (c) => c.json({ tema: readCookie(c, "tema") ?? null }));
    ctx.app.get("/forget", (c) => {
      forgetCookie(c, ctx.config, "tema");
      return c.json({ ok: true });
    });

    const setRes = await ctx.app.request("/set");
    const raw = setRes.headers.getSetCookie?.().find((value) => value.startsWith("tema=")) ?? "";
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
    expect(raw).toContain("Path=/");
    expect(raw).not.toContain("Secure"); // development

    const got = await ctx.app.request("/get", { headers: { cookie: "tema=gelap" } });
    expect(await got.json()).toEqual({ tema: "gelap" });

    const forget = await ctx.app.request("/forget");
    expect(forget.headers.getSetCookie?.().some((value) => value.startsWith("tema="))).toBe(true);
  });

  test("Secure aktif di production", async () => {
    const production = loadConfig({
      APP_ENV: "production",
      APP_JWT_SECRET: "secret-production-yang-panjang-sekali",
      APP_KEY: "app-key-production-yang-panjang-sekali",
    });
    ctx.app.get("/set-secure", (c) => {
      writeCookie(c, production, "tema", "gelap");
      return c.json({ ok: true });
    });

    const res = await ctx.app.request("/set-secure");
    const raw = res.headers.getSetCookie?.().find((value) => value.startsWith("tema=")) ?? "";
    expect(raw).toContain("Secure");
  });
});

describe("redirect helpers", () => {
  test("redirectTo dan redirectRoute", async () => {
    ctx.app.get("/to", (c) => redirectTo(c, "/users", 303));
    ctx.app.get("/named", (c) => redirectRoute(c, "users.index"));

    const to = await ctx.app.request("/to");
    expect(to.status).toBe(303);
    expect(to.headers.get("location")).toBe("/users");

    const named = await ctx.app.request("/named");
    expect(named.headers.get("location")).toBe("/users");
  });

  test("redirectBack hanya untuk host yang sama", async () => {
    ctx.app.get("/back", (c) => redirectBack(c, "/fallback"));

    const sameHost = await ctx.app.request("/back", {
      headers: { referer: "http://localhost/users?page=2", host: "localhost" },
    });
    expect(sameHost.headers.get("location")).toBe("/users?page=2");

    const foreign = await ctx.app.request("/back", {
      headers: { referer: "https://jahat.example/steal", host: "localhost" },
    });
    expect(foreign.headers.get("location")).toBe("/fallback");

    const none = await ctx.app.request("/back");
    expect(none.headers.get("location")).toBe("/fallback");
  });

  test("safeRedirectPath membuang host asing", () => {
    expect(safeRedirectPath("/users?page=2")).toBe("/users?page=2");
    expect(safeRedirectPath("https://jahat.example/x")).toBe("/x");
    expect(safeRedirectPath(null)).toBe("/");
    expect(safeRedirectPath("")).toBe("/");
  });

  test("redirectWith mem-flash data ke session", async () => {
    ctx.app.get("/flash", (c) =>
      redirectWith(c, "/tujuan", { status: "Tersimpan", errors: { name: ["wajib"] } }),
    );

    const res = await ctx.app.request("/flash");
    const id = cookieFrom(res)?.split("=")[1] ?? "";
    const row = await ctx.db.query<{ payload: string }>(
      "SELECT payload FROM sessions WHERE id = ?",
      [id],
    );

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/tujuan");
    expect(row[0]?.payload).toContain("Tersimpan");
  });
});

describe("halaman depan", () => {
  test("meta csrf-token terisi", async () => {
    const res = await ctx.app.request("/");
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toMatch(/name="csrf-token" content="[A-Za-z0-9_-]{20,}"/);
  });
});
