import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { users } from "../../database/factories";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext({ SESSION_TTL: "172800" });
});

interface LoginPage {
  html: string;
  token: string;
  cookie: string;
}

async function loginPage(query = ""): Promise<LoginPage> {
  const res = await ctx.app.request(`/login${query}`);
  const html = await res.text();
  const token = /name="_token" value="([^"]+)"/.exec(html)?.[1] ?? "";
  const cookie =
    res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";

  expect(res.status).toBe(200);
  expect(token.length).toBeGreaterThan(20);

  return { html, token, cookie };
}

function form(fields: Record<string, string>): URLSearchParams {
  return new URLSearchParams(fields);
}

async function postLogin(page: LoginPage, fields: Record<string, string>, query = "") {
  return ctx.app.request(`/login${query}`, {
    method: "POST",
    headers: {
      cookie: page.cookie,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form({ _token: page.token, ...fields }),
  });
}

async function seedUser(email = "budi@example.com", password = "secret-secret") {
  return users().withPassword(password).createOne({ email, name: "Budi" });
}

describe("GET /login", () => {
  test("renders the form with a CSRF token and a session cookie", async () => {
    const page = await loginPage();

    expect(page.html).toContain('action="/login"');
    expect(page.html).toContain('name="email"');
    expect(page.html).toContain('name="password"');
    expect(page.cookie).toContain("horrra_session=");
  });

  test("carries the intended path in the form action", async () => {
    const page = await loginPage("?next=%2Fdashboard");

    expect(page.html).toContain('action="/login?next=%2Fdashboard"');
  });

  test("redirects to the dashboard when already signed in", async () => {
    await seedUser();
    const page = await loginPage();
    const login = await postLogin(page, { email: "budi@example.com", password: "secret-secret" });
    const cookie = login.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? page.cookie;

    const res = await ctx.app.request("/login", { headers: { cookie } });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/dashboard");
  });
});

describe("POST /login", () => {
  test("rejects a wrong password and shows the error on the next render", async () => {
    await seedUser();
    const page = await loginPage();

    const res = await postLogin(page, { email: "budi@example.com", password: "wrong" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login");

    const retry = await ctx.app.request("/login", { headers: { cookie: page.cookie } });
    expect(await retry.text()).toContain("Incorrect email or password");
  });

  test("rejects an unknown email without leaking it", async () => {
    const page = await loginPage();
    const res = await postLogin(page, { email: "missing@example.com", password: "secret-secret" });

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login");
  });

  test("reports field validation errors", async () => {
    const page = await loginPage();
    const res = await postLogin(page, { email: "not-an-email", password: "" });

    expect(res.status).toBe(303);
    const retry = await ctx.app.request("/login", { headers: { cookie: page.cookie } });
    const html = await retry.text();
    expect(html).toContain("Invalid email");
    expect(html).toContain("Password is required");
  });

  test("signs in, regenerates the session id, and reaches the dashboard", async () => {
    await seedUser();
    const page = await loginPage();

    const res = await postLogin(page, { email: "budi@example.com", password: "secret-secret" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/dashboard");

    const cookie =
      res.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";
    expect(cookie).not.toBe(page.cookie); // session fixation protection

    const dashboard = await ctx.app.request("/dashboard", { headers: { cookie } });
    expect(dashboard.status).toBe(200);
    const html = await dashboard.text();
    expect(html).toContain("budi@example.com");
    expect(html).toContain("Signed in as");
  });

  test("honours a local next path", async () => {
    await seedUser();
    const page = await loginPage("?next=%2Fdashboard");

    const res = await postLogin(page, { email: "budi@example.com", password: "secret-secret" }, "?next=%2Fdashboard");

    expect(res.headers.get("location")).toBe("/dashboard");
  });

  test("ignores a foreign next path", async () => {
    await seedUser();
    const page = await loginPage();

    const res = await postLogin(
      page,
      { email: "budi@example.com", password: "secret-secret" },
      "?next=https://evil.example/steal",
    );

    expect(res.headers.get("location")).toBe("/dashboard");
  });

  test("requires a CSRF token", async () => {
    await seedUser();
    const page = await loginPage();

    const res = await ctx.app.request("/login", {
      method: "POST",
      headers: { cookie: page.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: form({ email: "budi@example.com", password: "secret-secret" }),
    });

    expect(res.status).toBe(403);
  });
});

describe("protected pages", () => {
  test("redirects a guest to the login page with the intended path", async () => {
    const res = await ctx.app.request("/dashboard");

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login?next=%2Fdashboard");
  });

  test("logout clears the session", async () => {
    await seedUser();
    const page = await loginPage();
    const login = await postLogin(page, { email: "budi@example.com", password: "secret-secret" });
    const cookie =
      login.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";

    // The login rotated the session id, so read the token from the dashboard.
    const dashboardPage = await ctx.app.request("/dashboard", { headers: { cookie } });
    const logoutToken = /name="_token" value="([^"]+)"/.exec(await dashboardPage.text())?.[1] ?? "";

    const res = await ctx.app.request("/logout", {
      method: "POST",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: form({ _token: logoutToken }),
    });

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");

    const dashboard = await ctx.app.request("/dashboard", { headers: { cookie } });
    expect(dashboard.status).toBe(302);
    expect(dashboard.headers.get("location")).toContain("/login");
  });

  test("a session pointing at a deleted user is cleaned up", async () => {
    const user = await seedUser();
    const page = await loginPage();
    const login = await postLogin(page, { email: "budi@example.com", password: "secret-secret" });
    const cookie =
      login.headers.getSetCookie?.().find((value) => value.includes("horrra_session="))?.split(";")[0] ?? "";

    await ctx.db.run("DELETE FROM users WHERE id = ?", [user.id]);

    const res = await ctx.app.request("/dashboard", { headers: { cookie } });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("/login");
  });
});
