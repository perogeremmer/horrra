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

describe("Factory basics", () => {
  test("make does not touch the database", async () => {
    const attributes = await users().make();

    expect(attributes.name).toBeTruthy();
    expect(attributes.email).toContain("@example.com");
    expect(attributes.role).toBe("user");
    expect(await User.count()).toBe(0);
  });

  test("createOne stores a single row", async () => {
    const user = await users().createOne();

    expect(user.id).toBeGreaterThan(0);
    expect(await User.count()).toBe(1);
    expect(await User.findByEmail(user.email)).toMatchObject({ id: user.id });
  });

  test("count creates several rows with unique emails", async () => {
    const rows = await users().count(3).create();

    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.email)).size).toBe(3);
    expect(await User.count()).toBe(3);
  });

  test("count(0) creates nothing", async () => {
    expect(await users().count(0).create()).toEqual([]);
    expect(await User.count()).toBe(0);
  });

  test("state and overrides are applied", async () => {
    const user = await users()
      .admin()
      .named("Rina")
      .createOne({ email: "rina@example.com" });

    expect(user.role).toBe("admin");
    expect(user.name).toBe("Rina");
    expect(user.email).toBe("rina@example.com");
  });

  test("factory instances do not share state", async () => {
    const admin = await users().admin().createOne();
    const plain = await users().createOne();

    expect(admin.role).toBe("admin");
    expect(plain.role).toBe("user");
  });

  test("withPassword stores a PBKDF2 hash", async () => {
    const user = await users().withPassword("secret-secret").createOne();

    const row = await User.find<UserRow>(user.id);
    expect(row?.password_hash).toStartWith("pbkdf2$");
    expect(await verifyPassword("secret-secret", row?.password_hash ?? null)).toBe(true);
    expect(await verifyPassword("wrong", row?.password_hash ?? null)).toBe(false);
  });

  test("a negative count is rejected", () => {
    expect(() => users().count(-1)).toThrow(/Invalid factory count/);
  });
});

describe("PostFactory and UploadFactory", () => {
  test("a post needs a user through forUser()", async () => {
    const author = await users().createOne();
    const post = await posts().forUser(author).createOne();

    expect(post.user_id).toBe(author.id);
    expect(post.published).toBe(1); // SQLite stores booleans as 0/1

    const draft = await posts().forUser(author.id).draft().createOne();
    expect(draft.published).toBe(0);
  });

  test("an upload has a default path and mime, and can switch to pdf", async () => {
    const owner = await users().createOne();

    const image = await uploads().forUser(owner).createOne();
    expect(image.user_id).toBe(owner.id);
    expect(image.mime).toBe("image/png");
    expect(image.path).toMatch(/^uploads\/\d{4}\/\d{2}\/.+\.png$/);

    const pdf = await uploads().forUser(owner.id).pdf().createOne();
    expect(pdf.mime).toBe("application/pdf");
    expect(pdf.path).toEndWith(".pdf");
  });

  test("factories can be used to prepare endpoint data", async () => {
    const author = await users().createOne({ email: "budi@example.com" });
    await posts().forUser(author).count(2).create();

    const res = await ctx.app.request(`/api/users/${author.id}/posts`, {
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: unknown[] }).data).toHaveLength(2);
  });
});
