import { beforeAll, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

describe("GET /api/health", () => {
  test("is public and reports every check", async () => {
    const res = await ctx.app.request("/api/health");

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      app: string;
      uptimeSeconds: number;
      checks: Record<string, { ok: boolean; driver: string; detail?: Record<string, number> }>;
    };

    expect(body.status).toBe("ok");
    expect(body.app).toBe("Horrra");
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Object.keys(body.checks).sort()).toEqual([
      "database",
      "mail",
      "queue",
      "session",
      "storage",
    ]);

    expect(body.checks.database).toMatchObject({ ok: true, driver: "bun-sqlite" });
    expect(body.checks.database?.detail?.migrationsPending).toBe(0);
    expect(body.checks.queue).toMatchObject({ ok: true, driver: "memory" });
    expect(body.checks.mail).toMatchObject({ ok: true, driver: "memory" });
  });

  test("liveness does not touch dependencies", async () => {
    const res = await ctx.app.request("/api/health/live");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });

  test("readiness checks the database", async () => {
    const res = await ctx.app.request("/api/health/ready");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", database: "bun-sqlite" });
  });

});

describe("middleware auth", () => {
  test("401 without a token", async () => {
    const res = await ctx.app.request("/api/users");
    expect(res.status).toBe(401);
  });

  test("401 with a wrong token", async () => {
    const res = await ctx.app.request("/api/users", {
      headers: { authorization: "Bearer wrong" },
    });
    expect(res.status).toBe(401);
  });

  test("200 with a valid token", async () => {
    const res = await ctx.app.request("/api/users", { headers: ctx.authHeaders });
    expect(res.status).toBe(200);
  });
});

describe("POST /api/users", () => {
  test("422 for an invalid payload", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "", email: "not-an-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { message: string; details: unknown } };
    expect(body.error.message).toContain("Invalid user data");
    expect(body.error.details).toBeDefined();
  });

  test("201 when creating a user + welcome email job is queued", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest(
        { name: "Siti", email: "siti@example.com", password: "secret123", role: "admin" },
        ctx.authHeaders,
      ),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { id: number; name: string; email: string; role: string; password_hash?: string };
    };
    expect(body.data.name).toBe("Siti");
    expect(body.data.email).toBe("siti@example.com");
    expect(body.data.role).toBe("admin");
    // the secret column is left out of the response; the hash is stored as PBKDF2
    expect(body.data.password_hash).toBeUndefined();

    const stored = await ctx.db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = ?",
      ["siti@example.com"],
    );
    expect(stored[0]?.password_hash).toStartWith("pbkdf2$");
    expect(ctx.queue.size).toBe(1);
  });

  test("409 for a duplicate email", async () => {
    const payload = { name: "Siti Again", email: "siti@example.com" };
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest(payload, ctx.authHeaders),
    });

    expect(res.status).toBe(409);
  });
});

describe("GET/DELETE /api/users", () => {
  test("list + pagination meta", async () => {
    const res = await ctx.app.request("/api/users?page=1&per_page=5", {
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: unknown[];
      meta: { total: number; page: number; perPage: number; lastPage: number };
    };
    expect(body.data.length).toBe(1);
    expect(body.meta).toMatchObject({ total: 1, page: 1, perPage: 5, lastPage: 1 });
  });

  test("shows the user detail", async () => {
    const res = await ctx.app.request("/api/users/1", { headers: ctx.authHeaders });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { email: string } };
    expect(body.data.email).toBe("siti@example.com");
  });

  test("404 for a user that does not exist", async () => {
    const res = await ctx.app.request("/api/users/9999", { headers: ctx.authHeaders });
    expect(res.status).toBe(404);
  });

  test("deletes the user", async () => {
    const res = await ctx.app.request("/api/users/1", {
      method: "DELETE",
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: number };
    expect(body.deleted).toBe(1);

    const missing = await ctx.app.request("/api/users/1", { headers: ctx.authHeaders });
    expect(missing.status).toBe(404);
  });
});

describe("posts + raw query", () => {
  test("creates a post then fetches it with its author", async () => {
    const created = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "Andi", email: "andi@example.com" }, ctx.authHeaders),
    });
    const user = (await created.json()) as { data: { id: number } };

    const res = await ctx.app.request("/api/posts", {
      method: "POST",
      ...jsonRequest({ user_id: user.data.id, title: "Hello", body: "Body" }, ctx.authHeaders),
    });

    expect(res.status).toBe(201);
    const post = (await res.json()) as { data: { id: number; title: string } };
    expect(post.data.title).toBe("Hello");

    const detail = await ctx.app.request(`/api/posts/${post.data.id}`, {
      headers: ctx.authHeaders,
    });
    const body = (await detail.json()) as { data: { author: { name: string } } };
    expect(body.data.author.name).toBe("Andi");
  });

  test("raw query join users -> posts", async () => {
    const res = await ctx.app.request("/api/raw/users?limit=10", { headers: ctx.authHeaders });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { email: string; posts: number }[];
      sql: string;
    };
    expect(body.sql).toContain("LEFT JOIN");
    const andi = body.data.find((row) => row.email === "andi@example.com");
    expect(andi?.posts).toBe(1);
  });

  test("422 when user_id does not exist", async () => {
    const res = await ctx.app.request("/api/posts", {
      method: "POST",
      ...jsonRequest({ user_id: 9999, title: "Failure" }, ctx.authHeaders),
    });
    expect(res.status).toBe(422);
  });
});
