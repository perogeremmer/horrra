import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import {
  AuthorizationError,
  Gate,
  UnknownAbilityError,
} from "@horrra/core/Auth/Gate";
import { gate as appGate } from "../../app/Auth/abilities";
import { Database } from "@horrra/core/Database/Database";
import type { AuthUser } from "@horrra/core/Http/context";

const admin: AuthUser = { id: 1, role: "admin" };
const user: AuthUser = { id: 2, role: "user" };

describe("Gate", () => {
  test("define and allows/denies", async () => {
    const gate = new Gate().define("admin", (actor) => actor.role === "admin");

    expect(await gate.allows(admin, "admin")).toBe(true);
    expect(await gate.allows(user, "admin")).toBe(false);
    expect(await gate.denies(user, "admin")).toBe(true);
    expect(gate.has("admin")).toBe(true);
    expect(gate.abilities()).toEqual(["admin"]);
  });

  test("ability with a subject", async () => {
    const gate = new Gate().define(
      "post.update",
      (actor, subject) => (subject as { authorId: number }).authorId === Number(actor.id),
    );

    expect(await gate.allows(user, "post.update", { authorId: 2 })).toBe(true);
    expect(await gate.allows(user, "post.update", { authorId: 3 })).toBe(false);
  });

  test("async ability", async () => {
    const gate = new Gate().define("slow", async (actor) => {
      await Bun.sleep(1);
      return actor.id === 1;
    });

    expect(await gate.allows(admin, "slow")).toBe(true);
  });

  test("before() can grant full access", async () => {
    const gate = new Gate()
      .define("anything", () => false)
      .before((actor) => (actor.role === "admin" ? true : undefined));

    expect(await gate.allows(admin, "anything")).toBe(true);
    expect(await gate.allows(user, "anything")).toBe(false);
  });

  test("an unknown ability throws a clear error", async () => {
    const gate = new Gate();

    await expect(gate.allows(user, "missing")).rejects.toBeInstanceOf(UnknownAbilityError);
  });

  test("duplicate registration and an empty name are rejected", () => {
    const gate = new Gate().define("a", () => true);

    expect(() => gate.define("a", () => false)).toThrow(/is already registered/);
    expect(() => gate.define("  ", () => true)).toThrow(/is required/);
    expect(() => gate.override("a", () => false)).not.toThrow();
  });

  test("authorize: 401 without a user, 403 when denied", async () => {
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

  test("AuthorizationError carries the ability name", () => {
    const error = new AuthorizationError("upload.delete");

    expect(error.status).toBe(403);
    expect(error.ability).toBe("upload.delete");
    expect(error.details).toEqual({ ability: "upload.delete" });
  });
});

describe("built-in abilities", () => {
  test("admin and upload ownership", async () => {
    expect(await appGate.allows(admin, "admin")).toBe(true);
    expect(await appGate.allows(user, "admin")).toBe(false);

    expect(await appGate.allows(user, "upload.view", { user_id: 2 })).toBe(true);
    expect(await appGate.allows(user, "upload.view", { user_id: 99 })).toBe(false);
    expect(await appGate.allows(admin, "upload.view", { user_id: 99 })).toBe(true);
    expect(await appGate.allows(user, "upload.view", null)).toBe(false);
    expect(await appGate.allows(user, "upload.view", { user_id: null })).toBe(false);
  });
});

describe("authorize in the upload endpoint", () => {
  let ctx: TestContext;
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  async function registerUser(email: string) {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Tester", email, password: "secret-secret" }),
    });
    const body = (await res.json()) as { data: { user: { id: number; role: string }; token: string } };
    return body.data;
  }

  async function uploadAs(token: string) {
    const form = new FormData();
    form.set("file", new File([PNG], "photo.png", { type: "image/png" }));

    const res = await ctx.app.request("/api/uploads", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });

    return (await res.json()) as { data: { id: number; url: string; user_id: number } };
  }

  test("public registration cannot pick the admin role", async () => {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({
        name: "Sneaky",
        email: "sneaky@example.com",
        password: "secret-secret",
        role: "admin",
      }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { user: { role: string } } };
    expect(body.data.user.role).toBe("user");
  });

  test("the owner may read, another user gets 403 with the ability name", async () => {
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

  test("an admin may read another user's file", async () => {
    const owner = await registerUser("owner@example.com");
    const adminUser = await registerUser("admin@example.com");
    await Database.execute("UPDATE users SET role = 'admin' WHERE id = ?", [adminUser.user.id]);

    const login = await ctx.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "admin@example.com", password: "secret-secret" }),
    });
    const token = ((await login.json()) as { data: { token: string } }).data.token;

    const created = await uploadAs(owner.token);
    const res = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
  });

  test("deleting someone else's file is denied through the upload.delete ability", async () => {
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
