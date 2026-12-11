import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { verifyJwt } from "../../app/Support/jwt";
import { hashPassword, needsRehash, verifyPassword } from "../../app/Support/hash";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

interface AuthBody {
  data: {
    user: { id: number; name: string; email: string; role: string; password_hash?: string };
    token: string;
    token_type: string;
    expires_in: number;
  };
}

async function register(overrides: Record<string, unknown> = {}) {
  return ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({
      name: "Rina",
      email: "rina@example.com",
      password: "rahasia-rahasia",
      ...overrides,
    }),
  });
}

async function login(email = "rina@example.com", password = "rahasia-rahasia") {
  return ctx.app.request("/api/auth/login", {
    method: "POST",
    ...jsonRequest({ email, password }),
  });
}

describe("POST /api/auth/register", () => {
  test("201 dengan user publik + token", async () => {
    const res = await register();

    expect(res.status).toBe(201);
    const body = (await res.json()) as AuthBody;

    expect(body.data.user.email).toBe("rina@example.com");
    expect(body.data.user.password_hash).toBeUndefined();
    expect(body.data.token_type).toBe("Bearer");
    expect(body.data.expires_in).toBe(ctx.config.jwtTtlSeconds);

    const { payload } = await verifyJwt(body.data.token, {
      secret: ctx.config.jwtSecret,
      issuer: ctx.config.jwtIssuer,
    });
    expect(payload.sub).toBe(String(body.data.user.id));
    expect(payload.email).toBe("rina@example.com");
  });

  test("password disimpan sebagai hash PBKDF2", async () => {
    await register();

    const row = await ctx.db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = ?",
      ["rina@example.com"],
    );

    expect(row[0]?.password_hash).toStartWith("pbkdf2$");
    expect(row[0]?.password_hash).not.toContain("rahasia-rahasia");
  });

  test("422 untuk payload tidak valid", async () => {
    const res = await register({ email: "bukan-email", password: "pendek" });

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { message: string; details: unknown } };
    expect(body.error.message).toContain("tidak valid");
    expect(body.error.details).toBeDefined();
  });

  test("409 untuk email duplikat", async () => {
    await register();
    const res = await register();

    expect(res.status).toBe(409);
  });
});

describe("POST /api/auth/login", () => {
  test("200 dengan kredensial benar", async () => {
    await register();
    const res = await login();

    expect(res.status).toBe(200);
    const body = (await res.json()) as AuthBody;
    expect(body.data.token.length).toBeGreaterThan(20);
    expect(body.data.user.password_hash).toBeUndefined();
  });

  test("401 untuk password salah", async () => {
    await register();
    const res = await login("rina@example.com", "password-salah");

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("Email atau password salah");
  });

  test("401 untuk email tidak terdaftar", async () => {
    const res = await login("tidak-ada@example.com", "apa-saja-boleh");

    expect(res.status).toBe(401);
  });

  test("hash legacy sha256 tetap bisa login", async () => {
    const legacy = await hashPassword("legacy-password");
    // simulasikan hash lama: sha256 hex
    const { sha256 } = await import("../../app/Support/hash");
    await ctx.db.run(
      "INSERT INTO users (name, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ["Legacy", "legacy@example.com", await sha256("legacy-password"), "user", new Date().toISOString(), new Date().toISOString()],
    );
    expect(legacy).toStartWith("pbkdf2$");

    const res = await login("legacy@example.com", "legacy-password");
    expect(res.status).toBe(200);

    // setelah login, hash di-upgrade ke PBKDF2
    const row = await ctx.db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = ?",
      ["legacy@example.com"],
    );
    expect(row[0]?.password_hash).toStartWith("pbkdf2$");
  });
});

describe("GET /api/auth/me", () => {
  test("200 dengan token valid", async () => {
    const registerRes = await register();
    const { data } = (await registerRes.json()) as AuthBody;

    const res = await ctx.app.request("/api/auth/me", {
      headers: { authorization: `Bearer ${data.token}` },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { user: { email: string }; claims: { sub: string } };
    };
    expect(body.data.user.email).toBe("rina@example.com");
    expect(body.data.claims.sub).toBe(String(data.user.id));
  });

  test("401 tanpa token", async () => {
    const res = await ctx.app.request("/api/auth/me");

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("token_missing");
  });

  test("401 untuk token rusak", async () => {
    const res = await ctx.app.request("/api/auth/me", {
      headers: { authorization: "Bearer bukan.jwt.valid" },
    });

    expect(res.status).toBe(401);
  });

  test("401 untuk token kedaluwarsa", async () => {
    const { signJwt } = await import("../../app/Support/jwt");
    const expired = await signJwt(
      { sub: "1" },
      { secret: ctx.config.jwtSecret, issuer: ctx.config.jwtIssuer, expiresInSeconds: -5 },
    );

    const res = await ctx.app.request("/api/auth/me", {
      headers: { authorization: `Bearer ${expired}` },
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("expired");
  });
});

describe("POST /api/auth/logout", () => {
  test("200 dan mengembalikan id user", async () => {
    const registerRes = await register();
    const { data } = (await registerRes.json()) as AuthBody;

    const res = await ctx.app.request("/api/auth/logout", {
      method: "POST",
      headers: { authorization: `Bearer ${data.token}` },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { logged_out: boolean; user_id: number } };
    expect(body.data.logged_out).toBe(true);
    expect(body.data.user_id).toBe(data.user.id);
  });
});

describe("password hashing", () => {
  test("verifyPassword menerima PBKDF2 dan menolak password salah", async () => {
    const hash = await hashPassword("kata-sandi-aman");

    expect(await verifyPassword("kata-sandi-aman", hash)).toBe(true);
    expect(await verifyPassword("kata-sandi-lain", hash)).toBe(false);
    expect(await verifyPassword("apa pun", null)).toBe(false);
    expect(needsRehash(hash)).toBe(false);
  });

  test("hash dengan iterasi lebih rendah perlu rehash", async () => {
    const weak = await hashPassword("kata-sandi-aman", 1000);

    expect(await verifyPassword("kata-sandi-aman", weak)).toBe(true);
    expect(needsRehash(weak)).toBe(true);
    expect(needsRehash("0".repeat(64))).toBe(true);
  });
});
