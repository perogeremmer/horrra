import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTestContext, type TestContext } from "../helpers";
import { namedRoutes, route, RouteRegistry } from "@horrra/core/Http/Router";

const ROOT = join(import.meta.dir, "..", "..");

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("RouteRegistry", () => {
  test("register, find, has, all", () => {
    const registry = new RouteRegistry();

    registry.register("users.show", "get", "/users/:id");
    registry.register("users.index", "GET", "/users");

    expect(registry.has("users.show")).toBe(true);
    expect(registry.find("users.show")).toEqual({
      name: "users.show",
      method: "GET",
      path: "/users/:id",
    });
    expect(registry.all().map((item) => item.name)).toEqual(["users.show", "users.index"]);
  });

  test("duplicate names are rejected, except the exact same route", () => {
    const registry = new RouteRegistry().register("a", "GET", "/a");

    expect(() => registry.register("a", "GET", "/a")).not.toThrow();
    expect(() => registry.register("a", "POST", "/a")).toThrow(/is already used/);
    expect(() => registry.register("a", "GET", "/other")).toThrow(/is already used/);
    expect(() => registry.register("  ", "GET", "/x")).toThrow(/is required/);
  });

  test("url fills in parameters and encodes their values", () => {
    const registry = new RouteRegistry()
      .register("users.show", "GET", "/users/:id")
      .register("posts.show", "GET", "/users/:userId/posts/:postId")
      .register("home", "GET", "/");

    expect(registry.url("users.show", { id: 7 })).toBe("/users/7");
    expect(registry.url("posts.show", { userId: 1, postId: "a b" })).toBe(
      "/users/1/posts/a%20b",
    );
    expect(registry.url("home")).toBe("/");
  });

  test("a missing parameter or an unknown name throws", () => {
    const registry = new RouteRegistry().register("users.show", "GET", "/users/:id");

    expect(() => registry.url("users.show")).toThrow(/Parameter "id" is required/);
    expect(() => registry.url("missing.route")).toThrow(/is not registered/);
    expect(() => registry.url("missing.route")).toThrow(/users.show/);
  });

  test("clear empties the registry", () => {
    const registry = new RouteRegistry().register("a", "GET", "/a");
    registry.clear();

    expect(registry.all()).toEqual([]);
    expect(registry.has("a")).toBe(false);
  });
});

describe("named routes in the app", () => {
  test("route() builds a URL from a registered route", () => {
    expect(route("home")).toBe("/");
    expect(route("users.index")).toBe("/users");
    expect(route("api.users.show", { id: 5 })).toBe("/api/users/5");
    expect(route("api.uploads.show", { id: 9 })).toBe("/api/uploads/9");
    expect(route("api.posts.show", { id: "3" })).toBe("/api/posts/3");
  });

  test("every name points to a method + path that is actually registered", () => {
    const registered = new Set(ctx.app.routes.map((item) => `${item.method} ${item.path}`));

    for (const named of namedRoutes.all()) {
      expect(registered.has(`${named.method} ${named.path}`)).toBe(true);
    }
  });

  test("there are no duplicate names", () => {
    const names = namedRoutes.all().map((item) => item.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("the upload URL uses the route() helper", async () => {
    const register = await ctx.app.request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Rina",
        email: "rina@example.com",
        password: "secret-secret",
      }),
    });
    const { token } = ((await register.json()) as { data: { token: string } }).data;

    const form = new FormData();
    form.set(
      "file",
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])], "a.png", {
        type: "image/png",
      }),
    );

    const res = await ctx.app.request("/api/uploads", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    const body = (await res.json()) as { data: { id: number; url: string } };

    expect(body.data.url).toBe(`/api/uploads/${body.data.id}`);
  });
});

describe("bun run routes", () => {
  test("prints the route table together with its names", async () => {
    const proc = Bun.spawn([process.execPath, "run", "scripts/routes.ts"], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });

    const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
    const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

    expect(await proc.exited).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("METHOD");
    expect(stdout).toContain("api.users.show");
    expect(stdout).toContain("/api/uploads/:id");
    expect(stdout).toMatch(/\d+ routes, \d+ named/);
  });
});
