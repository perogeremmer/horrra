import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Database } from "@horrra/core/Database/Database";
import { Post } from "../../app/Models/Post";
import { User } from "../../app/Models/User";
import { DatabaseSeeder } from "../../database/seeders/DatabaseSeeder";
import { PostSeeder } from "../../database/seeders/PostSeeder";
import { UserSeeder } from "../../database/seeders/UserSeeder";
import { resolveSeeder, seeders } from "../../database/seeders";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM posts");
  await Database.execute("DELETE FROM users");
});

describe("seeders", () => {
  test("UserSeeder idempotent", async () => {
    const seeder = new UserSeeder();

    await seeder.run();
    expect(await User.count()).toBe(3);

    await seeder.run(); // running it again adds no duplicates
    expect(await User.count()).toBe(3);
    expect(await User.findByEmail("budi@example.com")).not.toBeNull();
  });

  test("PostSeeder creates posts with an author and is idempotent", async () => {
    await new UserSeeder().run();
    const seeder = new PostSeeder();

    await seeder.run();
    expect(await Post.count()).toBe(3);

    const first = await Database.first<{ user_id: number }>(
      "SELECT user_id FROM posts ORDER BY id ASC LIMIT 1",
    );
    expect(first?.user_id ?? 0).toBeGreaterThan(0);

    await seeder.run();
    expect(await Post.count()).toBe(3);
  });

  test("PostSeeder without users only skips", async () => {
    await new PostSeeder().run();
    expect(await Post.count()).toBe(0);
  });

  test("DatabaseSeeder runs every seeder", async () => {
    await new DatabaseSeeder().run();

    expect(await User.count()).toBe(3);
    expect(await Post.count()).toBe(3);
  });

  test("registry & resolveSeeder", () => {
    // The registry order follows the generated file (DatabaseSeeder first, the rest alphabetically).
    expect(Object.keys(seeders).sort()).toEqual(["DatabaseSeeder", "PostSeeder", "UserSeeder"]);
    expect(resolveSeeder("UserSeeder")).toBeInstanceOf(UserSeeder);
    expect(() => resolveSeeder("MissingSeeder")).toThrow(/not found/);
  });
});
