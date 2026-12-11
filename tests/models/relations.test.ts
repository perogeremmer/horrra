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

  await Post.create<PostRow>({ user_id: budi.id, title: "Pertama" });
  await Post.create<PostRow>({ user_id: budi.id, title: "Kedua" });
  await Post.create<PostRow>({ user_id: siti.id, title: "Siti punya" });
});

describe("hasMany", () => {
  test("get, first, count, exists", async () => {
    const posts = User.posts(budi.id);

    expect((await posts.get()).map((post) => post.title)).toEqual(["Pertama", "Kedua"]);
    expect((await posts.first())?.title).toBe("Pertama");
    expect(await posts.count()).toBe(2);
    expect(await posts.exists()).toBe(true);
  });

  test("menerima baris model atau id", async () => {
    expect(await User.posts(budi).count()).toBe(2);
    expect(await User.posts(String(budi.id)).count()).toBe(2);
  });

  test("relasi kosong", async () => {
    const other = await User.create<UserRow>({ name: "Andi", email: "andi@example.com" });
    const posts = User.posts(other.id);

    expect(await posts.get()).toEqual([]);
    expect(await posts.first()).toBeNull();
    expect(await posts.count()).toBe(0);
    expect(await posts.exists()).toBe(false);
  });

  test("uploads memakai urutan terbaru", async () => {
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

  test("identifier tidak valid ditolak (anti injection)", async () => {
    expect(() =>
      // foreignKey disisipi SQL
      (User as unknown as { hasMany: Function }).hasMany("posts", "user_id; DROP TABLE users", 1),
    ).toThrow(/Identifier tidak valid/);

    expect(() =>
      (User as unknown as { hasMany: Function }).hasMany("posts; DROP", "user_id", 1),
    ).toThrow(/Identifier tidak valid/);
  });
});

describe("belongsTo", () => {
  test("mengambil pemilik relasi", async () => {
    const post = await Post.first<PostRow>("title", "Pertama");
    expect(post).not.toBeNull();

    const author = await Post.author(post!).get();
    expect(author?.email).toBe("budi@example.com");
    expect(await Post.author(post!).exists()).toBe(true);
  });

  test("menerima user_id langsung", async () => {
    const author = await Post.author(siti.id).get();
    expect(author?.email).toBe("siti@example.com");
  });

  test("pemilik tidak ada", async () => {
    // user_id 999 tidak ada (foreign key menjaga insert, jadi uji langsung).
    expect(await Post.author(999).get()).toBeNull();
    expect(await Post.author(999).exists()).toBe(false);
  });

  test("baris tanpa kolom kunci ditolak", () => {
    expect(() => keyOf({ title: "tanpa id" } as never)).toThrow(/tidak ada/);
  });
});

describe("relasi di endpoint", () => {
  test("GET /api/posts/:id menyertakan author", async () => {
    const post = await Post.first<PostRow>("title", "Pertama");
    const res = await ctx.app.request(`/api/posts/${post!.id}`, { headers: ctx.authHeaders });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { title: string; author: { email: string } } };
    expect(body.data.title).toBe("Pertama");
    expect(body.data.author.email).toBe("budi@example.com");
  });

  test("GET /api/users/:id/posts memakai relasi yang sama", async () => {
    const res = await ctx.app.request(`/api/users/${budi.id}/posts`, {
      headers: ctx.authHeaders,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { title: string }[] };
    expect(body.data.map((post) => post.title)).toEqual(["Pertama", "Kedua"]);
  });
});
