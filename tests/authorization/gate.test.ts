import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import {
  AuthorizationError,
  Gate,
  UnknownAbilityError,
} from "../../app/Auth/Gate";
import { gate as appGate } from "../../app/Auth/abilities";
import { Database } from "../../app/Database/Database";
import type { AuthUser } from "../../app/Http/context";

const admin: AuthUser = { id: 1, role: "admin" };
const user: AuthUser = { id: 2, role: "user" };

describe("Gate", () => {
  test("define dan allows/denies", async () => {
    const gate = new Gate().define("admin", (actor) => actor.role === "admin");

    expect(await gate.allows(admin, "admin")).toBe(true);
    expect(await gate.allows(user, "admin")).toBe(false);
    expect(await gate.denies(user, "admin")).toBe(true);
    expect(gate.has("admin")).toBe(true);
    expect(gate.abilities()).toEqual(["admin"]);
  });

  test("ability dengan subject", async () => {
    const gate = new Gate().define(
      "post.update",
      (actor, subject) => (subject as { authorId: number }).authorId === Number(actor.id),
    );

    expect(await gate.allows(user, "post.update", { authorId: 2 })).toBe(true);
    expect(await gate.allows(user, "post.update", { authorId: 3 })).toBe(false);
  });

  test("ability async", async () => {
    const gate = new Gate().define("slow", async (actor) => {
      await Bun.sleep(1);
      return actor.id === 1;
    });

    expect(await gate.allows(admin, "slow")).toBe(true);
  });

  test("before() bisa memberi akses penuh", async () => {
    const gate = new Gate()
      .define("apa-saja", () => false)
      .before((actor) => (actor.role === "admin" ? true : undefined));

    expect(await gate.allows(admin, "apa-saja")).toBe(true);
    expect(await gate.allows(user, "apa-saja")).toBe(false);
  });

  test("ability tidak dikenal melempar error jelas", async () => {
    const gate = new Gate();

    await expect(gate.allows(user, "tidak-ada")).rejects.toBeInstanceOf(UnknownAbilityError);
  });

  test("registrasi ganda dan nama kosong ditolak", () => {
    const gate = new Gate().define("a", () => true);

    expect(() => gate.define("a", () => false)).toThrow(/sudah terdaftar/);
    expect(() => gate.define("  ", () => true)).toThrow(/wajib diisi/);
    expect(() => gate.override("a", () => false)).not.toThrow();
  });

  test("authorize: 401 tanpa user, 403 saat ditolak", async () => {
    const gate = new Gate().define("upload.delete", (actor, subject) => {
      return (subject as { user_id: number }).user_id === Number(actor.id);
    });

    await expect(gate.authorize(undefined, "upload.delete", { user_id: 1 })).rejects.toMatchObject({
      status: 401,
    });

    await expect(gate.authorize(user, "upload.delete", { user_id: 1 })).rejects.toBeInstanceOf(
      AuthorizationError,
    );

    await expect(gate.authorize(user, "upload.delete", { user_id: 2 })).resolves.toBeUndefined();
  });

  test("AuthorizationError membawa nama ability", () => {
    const error = new AuthorizationError("upload.delete");

    expect(error.status).toBe(403);
    expect(error.ability).toBe("upload.delete");
    expect(error.details).toEqual({ ability: "upload.delete" });
  });
});

describe("ability bawaan", () => {
  test("admin dan kepemilikan upload", async () => {
    expect(await appGate.allows(admin, "admin")).toBe(true);
    expect(await appGate.allows(user, "admin")).toBe(false);

    expect(await appGate.allows(user, "upload.view", { user_id: 2 })).toBe(true);
    expect(await appGate.allows(user, "upload.view", { user_id: 99 })).toBe(false);
    expect(await appGate.allows(admin, "upload.view", { user_id: 99 })).toBe(true);
    expect(await appGate.allows(user, "upload.view", null)).toBe(false);
    expect(await appGate.allows(user, "upload.view", { user_id: null })).toBe(false);
  });
});

describe("authorize di endpoint upload", () => {
  let ctx: TestContext;
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  async function registerUser(email: string) {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Uji", email, password: "rahasia-rahasia" }),
    });
    const body = (await res.json()) as { data: { user: { id: number; role: string }; token: string } };
    return body.data;
  }

  async function uploadAs(token: string) {
    const form = new FormData();
    form.set("file", new File([PNG], "foto.png", { type: "image/png" }));

    const res = await ctx.app.request("/api/uploads", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });

    return (await res.json()) as { data: { id: number; url: string; user_id: number } };
  }

  test("registrasi publik tidak bisa memilih role admin", async () => {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({
        name: "Nyeleneh",
        email: "nyeleneh@example.com",
        password: "rahasia-rahasia",
        role: "admin",
      }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { user: { role: string } } };
    expect(body.data.user.role).toBe("user");
  });

  test("pemilik boleh membaca, user lain 403 dengan nama ability", async () => {
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const created = await uploadAs(owner.token);

    const allowed = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(allowed.status).toBe(200);

    const denied = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${other.token}` },
    });
    expect(denied.status).toBe(403);
    const body = (await denied.json()) as { error: { message: string; details: { ability: string } } };
    expect(body.error.details.ability).toBe("upload.view");
  });

  test("admin boleh membaca file user lain", async () => {
    const owner = await registerUser("owner@example.com");
    const adminUser = await registerUser("admin@example.com");
    await Database.execute("UPDATE users SET role = 'admin' WHERE id = ?", [adminUser.user.id]);

    const login = await ctx.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "admin@example.com", password: "rahasia-rahasia" }),
    });
    const token = ((await login.json()) as { data: { token: string } }).data.token;

    const created = await uploadAs(owner.token);
    const res = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
  });

  test("hapus file orang lain ditolak lewat ability upload.delete", async () => {
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const created = await uploadAs(owner.token);

    const res = await ctx.app.request(created.data.url, {
      method: "DELETE",
      headers: { authorization: `Bearer ${other.token}` },
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { details: { ability: string } } };
    expect(body.error.details.ability).toBe("upload.delete");
  });
});
