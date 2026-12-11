import { beforeAll, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

describe("web routes (HTML / Eta)", () => {
  test("GET / merender template home", async () => {
    const res = await ctx.app.request("/");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const html = await res.text();
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Horrra");
    expect(html).toContain("bun-sqlite");
    expect(html).toContain("Yang sudah tersedia");
  });

  test("GET /users merender tabel users (kosong)", async () => {
    const res = await ctx.app.request("/users");

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<h1>Users</h1>");
    expect(html).toContain("Belum ada user");
  });

  test("GET /users menampilkan data dari model", async () => {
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

  test("404 HTML untuk route web yang tidak ada", async () => {
    const res = await ctx.app.request("/tidak-ada");

    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("404");
    expect(html).toContain("/tidak-ada");
  });

  test("404 JSON untuk route /api yang tidak ada", async () => {
    const res = await ctx.app.request("/api/health/tidak-ada");

    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("tidak ditemukan");
  });

  test("request id diteruskan bila dikirim client", async () => {
    const res = await ctx.app.request("/api/health", {
      headers: { "x-request-id": "req-test-123" },
    });
    const body = (await res.json()) as { requestId: string };

    expect(body.requestId).toBe("req-test-123");
  });
});
