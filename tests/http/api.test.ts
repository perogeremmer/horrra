import { beforeAll, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

describe("GET /api/health", () => {
  test("publik dan mengembalikan status db + queue", async () => {
    const res = await ctx.app.request("/api/health");

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      database: { driver: string };
      queue: string;
    };
    expect(body.status).toBe("ok");
    expect(body.database.driver).toBe("bun-sqlite");
    expect(body.queue).toBe("memory");
  });
});

describe("middleware auth", () => {
  test("401 tanpa token", async () => {
    const res = await ctx.app.request("/api/users");
    expect(res.status).toBe(401);
  });

  test("401 dengan token salah", async () => {
    const res = await ctx.app.request("/api/users", {
      headers: { authorization: "Bearer salah" },
    });
    expect(res.status).toBe(401);
  });

  test("200 dengan token benar", async () => {
    const res = await ctx.app.request("/api/users", { headers: ctx.authHeaders });
    expect(res.status).toBe(200);
  });
});

describe("POST /api/users", () => {
  test("422 untuk payload tidak valid", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "", email: "bukan-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { message: string; details: unknown } };
    expect(body.error.message).toContain("tidak valid");
    expect(body.error.details).toBeDefined();
  });

  test("201 saat membuat user + job welcome email diantrekan", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest(
        { name: "Siti", email: "siti@example.com", password: "rahasia123", role: "admin" },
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
    // kolom rahasia tidak ikut di response; hash disimpan sebagai PBKDF2
    expect(body.data.password_hash).toBeUndefined();

    const stored = await ctx.db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = ?",
      ["siti@example.com"],
    );
    expect(stored[0]?.password_hash).toStartWith("pbkdf2$");
    expect(ctx.queue.size).toBe(1);
  });

  test("409 untuk email duplikat", async () => {
    const payload = { name: "Siti Lagi", email: "siti@example.com" };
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

  test("detail user", async () => {
    const res = await ctx.app.request("/api/users/1", { headers: ctx.authHeaders });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { email: string } };
    expect(body.data.email).toBe("siti@example.com");
  });

  test("404 untuk user yang tidak ada", async () => {
    const res = await ctx.app.request("/api/users/9999", { headers: ctx.authHeaders });
    expect(res.status).toBe(404);
  });

  test("hapus user", async () => {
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
  test("buat post lalu ambil dengan author", async () => {
    const created = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "Andi", email: "andi@example.com" }, ctx.authHeaders),
    });
    const user = (await created.json()) as { data: { id: number } };

    const res = await ctx.app.request("/api/posts", {
      method: "POST",
      ...jsonRequest({ user_id: user.data.id, title: "Halo", body: "Isi" }, ctx.authHeaders),
    });

    expect(res.status).toBe(201);
    const post = (await res.json()) as { data: { id: number; title: string } };
    expect(post.data.title).toBe("Halo");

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

  test("422 saat user_id tidak ada", async () => {
    const res = await ctx.app.request("/api/posts", {
      method: "POST",
      ...jsonRequest({ user_id: 9999, title: "Gagal" }, ctx.authHeaders),
    });
    expect(res.status).toBe(422);
  });
});
