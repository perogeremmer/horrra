import { beforeAll, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

describe("web routes (HTML / Eta)", () => {
  test("GET / renders the home template", async () => {
    const res = await ctx.app.request("/");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const html = await res.text();
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Horrra");
    expect(html).toContain("bun-sqlite");
    expect(html).toContain("What is included");
  });

  test("GET /users renders the users table (empty)", async () => {
    const res = await ctx.app.request("/users");

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<h1>Users</h1>");
    expect(html).toContain("No users yet");
  });

  test("GET /users shows data from the model", async () => {
    await ctx.app.request("/api/users", {
      method: "POST",
      headers: { "content-type": "application/json", ...ctx.authHeaders },
      body: JSON.stringify({ name: "Budi", email: "budi.web@example.com" }),
    });

    const res = await ctx.app.request("/users");
    const html = await res.text();

    expect(html).toContain("budi.web@example.com");
    expect(html).toContain("Budi");
  });

  test("404 HTML for a web route that does not exist", async () => {
    const res = await ctx.app.request("/does-not-exist");

    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("404");
    expect(html).toContain("/does-not-exist");
  });

  test("404 JSON for an /api route that does not exist", async () => {
    const res = await ctx.app.request("/api/health/does-not-exist");

    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("not found");
  });

  test("the request id is passed through when the client sends one", async () => {
    const res = await ctx.app.request("/api/health", {
      headers: { "x-request-id": "req-test-123" },
    });
    const body = (await res.json()) as { requestId: string };

    expect(body.requestId).toBe("req-test-123");
  });
});
