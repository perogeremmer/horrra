import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Database } from "../../app/Database/Database";
import { verifyPassword } from "../../app/Support/hash";
import { posts, uploads, users } from "../../database/factories";
import { User, type UserRow } from "../../app/Models/User";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM uploads");
  await Database.execute("DELETE FROM posts");
  await Database.execute("DELETE FROM users");
});

describe("Factory dasar", () => {
  test("make tidak menyentuh database", async () => {
    const attributes = await users().make();

    expect(attributes.name).toBeTruthy();
    expect(attributes.email).toContain("@example.com");
    expect(attributes.role).toBe("user");
    expect(await User.count()).toBe(0);
  });

  test("createOne menyimpan satu baris", async () => {
    const user = await users().createOne();

    expect(user.id).toBeGreaterThan(0);
    expect(await User.count()).toBe(1);
    expect(await User.findByEmail(user.email)).toMatchObject({ id: user.id });
  });

  test("count membuat beberapa baris dengan email unik", async () => {
    const rows = await users().count(3).create();

    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.email)).size).toBe(3);
    expect(await User.count()).toBe(3);
  });

  test("count(0) tidak membuat apa pun", async () => {
    expect(await users().count(0).create()).toEqual([]);
    expect(await User.count()).toBe(0);
  });

  test("state dan override diterapkan", async () => {
    const user = await users()
      .admin()
      .named("Rina")
      .createOne({ email: "rina@example.com" });

    expect(user.role).toBe("admin");
    expect(user.name).toBe("Rina");
    expect(user.email).toBe("rina@example.com");
  });

  test("instance factory tidak berbagi state", async () => {
    const admin = await users().admin().createOne();
    const plain = await users().createOne();

    expect(admin.role).toBe("admin");
    expect(plain.role).toBe("user");
  });

  test("withPassword menyimpan hash PBKDF2", async () => {
    const user = await users().withPassword("rahasia-rahasia").createOne();

    const row = await User.find<UserRow>(user.id);
    expect(row?.password_hash).toStartWith("pbkdf2$");
    expect(await verifyPassword("rahasia-rahasia", row?.password_hash ?? null)).toBe(true);
    expect(await verifyPassword("salah", row?.password_hash ?? null)).toBe(false);
  });

  test("count negatif ditolak", () => {
    expect(() => users().count(-1)).toThrow(/tidak valid/);
  });
});

describe("PostFactory dan UploadFactory", () => {
  test("post butuh user lewat forUser()", async () => {
    const author = await users().createOne();
    const post = await posts().forUser(author).createOne();

    expect(post.user_id).toBe(author.id);
    expect(post.published).toBe(1); // SQLite menyimpan boolean sebagai 0/1

    const draft = await posts().forUser(author.id).draft().createOne();
    expect(draft.published).toBe(0);
  });

  test("upload punya path dan mime default, bisa diganti ke pdf", async () => {
    const owner = await users().createOne();

    const image = await uploads().forUser(owner).createOne();
    expect(image.user_id).toBe(owner.id);
    expect(image.mime).toBe("image/png");
    expect(image.path).toMatch(/^uploads\/\d{4}\/\d{2}\/.+\.png$/);

    const pdf = await uploads().forUser(owner.id).pdf().createOne();
    expect(pdf.mime).toBe("application/pdf");
    expect(pdf.path).toEndWith(".pdf");
  });

  test("factory bisa dipakai untuk menyiapkan data endpoint", async () => {
    const author = await users().createOne({ email: "budi@example.com" });
    await posts().forUser(author).count(2).create();

    const res = await ctx.app.request(`/api/users/${author.id}/posts`, {
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: unknown[] }).data).toHaveLength(2);
  });
});
