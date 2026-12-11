import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Database } from "../../app/Database/Database";
import { User, type UserRow } from "../../app/Models/User";
import { Post, type PostRow } from "../../app/Models/Post";
import { keyOf } from "../../app/Models/relations";

let ctx: TestContext;
let budi: UserRow;
let siti: UserRow;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM posts");
  await Database.execute("DELETE FROM users");

  budi = await User.create<UserRow>({ name: "Budi", email: "budi@example.com" });
  siti = await User.create<UserRow>({ name: "Siti", email: "siti@example.com" });

  await Post.create<PostRow>({ user_id: budi.id, title: "First" });
  await Post.create<PostRow>({ user_id: budi.id, title: "Second" });
  await Post.create<PostRow>({ user_id: siti.id, title: "Siti owns this" });
});

describe("hasMany", () => {
  test("get, first, count, exists", async () => {
    const posts = User.posts(budi.id);

    expect((await posts.get()).map((post) => post.title)).toEqual(["First", "Second"]);
    expect((await posts.first())?.title).toBe("First");
    expect(await posts.count()).toBe(2);
    expect(await posts.exists()).toBe(true);
  });

  test("accepts a model row or an id", async () => {
    expect(await User.posts(budi).count()).toBe(2);
    expect(await User.posts(String(budi.id)).count()).toBe(2);
  });

  test("empty relation", async () => {
    const other = await User.create<UserRow>({ name: "Andi", email: "andi@example.com" });
    const posts = User.posts(other.id);

    expect(await posts.get()).toEqual([]);
    expect(await posts.first()).toBeNull();
    expect(await posts.count()).toBe(0);
    expect(await posts.exists()).toBe(false);
  });

  test("uploads use the newest first order", async () => {
    await Database.execute(
      "INSERT INTO uploads (user_id, path, original_name, mime, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [budi.id, "uploads/1.png", "1.png", "image/png", 10, new Date().toISOString(), new Date().toISOString()],
    );
    await Database.execute(
      "INSERT INTO uploads (user_id, path, original_name, mime, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [budi.id, "uploads/2.png", "2.png", "image/png", 20, new Date().toISOString(), new Date().toISOString()],
    );

    const uploads = await User.uploads(budi.id).get();
    expect(uploads.map((row) => row.path)).toEqual(["uploads/2.png", "uploads/1.png"]);
  });

  test("an invalid identifier is rejected (anti injection)", async () => {
    expect(() =>
      // SQL injected into the foreignKey
      (User as unknown as { hasMany: Function }).hasMany("posts", "user_id; DROP TABLE users", 1),
    ).toThrow(/Invalid identifier/);

    expect(() =>
      (User as unknown as { hasMany: Function }).hasMany("posts; DROP", "user_id", 1),
    ).toThrow(/Invalid identifier/);
  });
});

describe("belongsTo", () => {
  test("fetches the relation owner", async () => {
    const post = await Post.first<PostRow>("title", "First");
    expect(post).not.toBeNull();

    const author = await Post.author(post!).get();
    expect(author?.email).toBe("budi@example.com");
    expect(await Post.author(post!).exists()).toBe(true);
  });

  test("accepts a user_id directly", async () => {
    const author = await Post.author(siti.id).get();
    expect(author?.email).toBe("siti@example.com");
  });

  test("the owner does not exist", async () => {
    // user_id 999 does not exist (the foreign key guards inserts, so test it directly).
    expect(await Post.author(999).get()).toBeNull();
    expect(await Post.author(999).exists()).toBe(false);
  });

  test("a row without the key column is rejected", () => {
    expect(() => keyOf({ title: "without id" } as never)).toThrow(/is missing from the model row/);
  });
});

describe("relations in endpoints", () => {
  test("GET /api/posts/:id includes the author", async () => {
    const post = await Post.first<PostRow>("title", "First");
    const res = await ctx.app.request(`/api/posts/${post!.id}`, { headers: ctx.authHeaders });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { title: string; author: { email: string } } };
    expect(body.data.title).toBe("First");
    expect(body.data.author.email).toBe("budi@example.com");
  });

  test("GET /api/users/:id/posts uses the same relation", async () => {
    const res = await ctx.app.request(`/api/users/${budi.id}/posts`, {
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { title: string }[] };
    expect(body.data.map((post) => post.title)).toEqual(["First", "Second"]);
  });
});
