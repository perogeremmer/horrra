import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { checkSchema, formatMismatches } from "@horrra/core/Database/SchemaCheck";
import { defineTable, schemaTables, users } from "../../database/schema";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("schema:check", () => {
  test("the declared schema matches the migrations", async () => {
    expect(await checkSchema(ctx.db, schemaTables)).toEqual([]);
  });

  test("detects a missing table", async () => {
    const ghost = defineTable("ghost_table", ["id", "name"]);
    const mismatches = await checkSchema(ctx.db, { ghost });

    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toMatchObject({
      table: "ghost_table",
      missingTable: true,
      missing: ["id", "name"],
    });
    expect(formatMismatches(mismatches)).toContain("table is missing");
  });

  test("detects columns missing from the database", async () => {
    const subset = defineTable("users", ["id", "name", "email", "nickname"]);
    const mismatches = await checkSchema(ctx.db, { users: subset });

    expect(mismatches[0]?.missing).toEqual(["nickname"]);
    expect(mismatches[0]?.extra).toEqual(
      expect.arrayContaining(["password_hash", "role", "created_at", "updated_at"]),
    );
    expect(formatMismatches(mismatches)).toContain("nickname");
  });

  test("detects columns that exist but are not declared", async () => {
    await ctx.db.run("ALTER TABLE users ADD COLUMN nickname TEXT");
    const mismatches = await checkSchema(ctx.db, { users });

    expect(mismatches[0]?.missing).toEqual([]);
    expect(mismatches[0]?.extra).toEqual(["nickname"]);
    expect(formatMismatches(mismatches)).toContain("database/schema.ts");
  });

  test("every declared table is covered by the map", () => {
    expect(Object.keys(schemaTables).sort()).toEqual([
      "activityLogs",
      "failedJobs",
      "migrations",
      "notifications",
      "posts",
      "rateLimits",
      "refreshTokens",
      "rememberTokens",
      "schedulerLocks",
      "sessions",
      "uploads",
      "users",
    ]);
  });
});
