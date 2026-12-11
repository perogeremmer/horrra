import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { User, type UserRow } from "../../app/Models/User";
import { Post, type PostRow } from "../../app/Models/Post";
import { Database } from "../../app/Database/Database";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await Database.execute("DELETE FROM posts");
  await Database.execute("DELETE FROM users");
});

describe("User model (ActiveRecord ringan)", () => {
  test("create + find + timestamps", async () => {
    const user = await User.create<UserRow>({
      name: "Budi",
      email: "budi@example.com",
      role: "admin",
    });

    expect(user.id).toBeGreaterThan(0);
    expect(user.created_at).toBeTruthy();
    expect(user.updated_at).toBe(user.created_at);

    const found = await User.find<UserRow>(user.id);
    expect(found?.email).toBe("budi@example.com");
    expect(await User.count()).toBe(1);
  });

  test("mass assignment hanya untuk kolom fillable", async () => {
    const user = await User.create<UserRow>({
      id: 999,
      name: "Siti",
      email: "siti@example.com",
      role: "user",
      is_admin: true,
    } as Record<string, unknown>);

    expect(user.id).not.toBe(999);
    const row = await Database.first<Record<string, unknown>>(
      "SELECT * FROM users WHERE id = ?",
      [user.id],
    );
    expect(row?.is_admin).toBeUndefined();
  });

  test("where + first + findByEmail", async () => {
    await User.create({ name: "A", email: "a@example.com", role: "user" });
    await User.create({ name: "B", email: "b@example.com", role: "admin" });

    const admins = await User.where<UserRow>("role", "admin");
    expect(admins).toHaveLength(1);
    expect(admins[0]?.name).toBe("B");

    const found = await User.findByEmail("a@example.com");
    expect(found?.name).toBe("A");
    expect(await User.exists("tidak-ada@example.com")).toBe(false);
  });

  test("update mengubah kolom + updated_at", async () => {
    const user = await User.create<UserRow>({ name: "A", email: "a@example.com" });

    const updated = await User.update<UserRow>(user.id, { name: "A Baru", role: "admin" });
    expect(updated?.name).toBe("A Baru");
    expect(updated?.role).toBe("admin");
    expect(updated?.updated_at).toBeTruthy();
  });

  test("delete mengembalikan jumlah baris", async () => {
    const user = await User.create<UserRow>({ name: "A", email: "a@example.com" });

    expect(await User.delete(user.id)).toBe(1);
    expect(await User.delete(user.id)).toBe(0);
    expect(await User.find(user.id)).toBeNull();
  });

  test("paginate", async () => {
    for (let index = 0; index < 7; index += 1) {
      await User.create({ name: `User ${index}`, email: `user${index}@example.com` });
    }

    const page = await User.paginate<UserRow>(2, 3);
    expect(page.total).toBe(7);
    expect(page.data).toHaveLength(3);
    expect(page.lastPage).toBe(3);
    expect(page.data[0]?.name).toBe("User 3");
  });

  test("raw query lewat model (join)", async () => {
    const user = await User.create<UserRow>({ name: "Budi", email: "budi@example.com" });
    await Post.create({ user_id: user.id, title: "Satu" });
    await Post.create({ user_id: user.id, title: "Dua" });

    const rows = await User.withPostCounts();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.posts).toBe(2);
  });

  test("identifier kolom divalidasi (anti injection)", async () => {
    await expect(User.where("role; DROP TABLE users", "admin")).rejects.toThrow();
    await expect(User.findByEmail("x")).resolves.toBeNull();
  });
});

describe("Post model", () => {
  test("byUser + author", async () => {
    const user = await User.create<UserRow>({ name: "Budi", email: "budi@example.com" });
    const post = await Post.create<PostRow>({ user_id: user.id, title: "Halo", published: true });

    expect(post.published).toBe(1); // boolean disimpan sebagai 0/1 di SQLite

    const posts = await Post.byUser(user.id);
    expect(posts).toHaveLength(1);

    const author = await Post.author(post).get();
    expect(author?.email).toBe("budi@example.com");
    expect(await Post.author(post.id).get()).toBeNull(); // id post bukan user id
  });
});
