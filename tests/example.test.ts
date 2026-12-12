import { describe, expect, test } from "bun:test";
import { createTestContext } from "./helpers";

/**
 * The example tests a fresh project starts with, the same idea as Laravel's
 * tests/Feature/ExampleTest.php and tests/Unit/ExampleTest.php.
 *
 * They only touch routes every app keeps, and they show how to boot the app
 * without a server. Delete them once you have your own tests.
 */
describe("unit example", () => {
  test("the test runner is wired up", () => {
    expect(true).toBe(true);
  });
});

describe("feature example", () => {
  // @web:start
  test("the home page responds", async () => {
    const ctx = await createTestContext();
    const res = await ctx.app.request("/");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  });
  // @web:end

  test("the health endpoint reports ok", async () => {
    const ctx = await createTestContext();
    const res = await ctx.app.request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });
});
