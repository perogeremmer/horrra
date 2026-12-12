import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { DEFAULT_API_TOKEN, loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("config guards", () => {
  test("production refuses the published API token", () => {
    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "production-jwt-secret-long-enough",
        APP_KEY: "production-app-key-long-enough",
      }),
    ).toThrow(/APP_API_TOKEN/);

    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "production-jwt-secret-long-enough",
        APP_KEY: "production-app-key-long-enough",
        APP_API_TOKEN: "production-api-token-long-enough",
      }),
    ).not.toThrow();
  });

  test("development keeps the documented default token", () => {
    expect(loadConfig({ APP_ENV: "development" }).apiToken).toBe(DEFAULT_API_TOKEN);
  });

  test("CORS defaults to a wildcard without credentials", () => {
    const config = loadConfig({ APP_ENV: "test" });

    expect(config.cors.origins).toEqual(["*"]);
    expect(config.cors.credentials).toBe(false);
    expect(config.cors.maxAgeSeconds).toBe(600);
    expect(config.securityHeaders).toBe(true);
    expect(config.maxBodyBytes).toBe(1024 * 1024);
  });

  test("CORS origins are parsed and credentials require explicit origins", () => {
    const config = loadConfig({
      APP_ENV: "test",
      CORS_ORIGINS: "https://app.example.com, https://admin.example.com",
      CORS_CREDENTIALS: "true",
      CORS_MAX_AGE: "120",
    });

    expect(config.cors.origins).toEqual(["https://app.example.com", "https://admin.example.com"]);
    expect(config.cors.credentials).toBe(true);
    expect(config.cors.maxAgeSeconds).toBe(120);

    expect(() => loadConfig({ APP_ENV: "test", CORS_CREDENTIALS: "true" })).toThrow(
      /CORS_CREDENTIALS/,
    );
  });

  test("limits and headers can be turned off", () => {
    const config = loadConfig({
      APP_ENV: "test",
      SECURITY_HEADERS: "0",
      MAX_BODY_BYTES: "2048",
    });

    expect(config.securityHeaders).toBe(false);
    expect(config.maxBodyBytes).toBe(2048);
  });
});

describe("security headers", () => {
  test("JSON responses get a locked down policy", async () => {
    const res = await ctx.app.request("/api/health");

    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(res.headers.get("permissions-policy")).toContain("camera=()");
  });

  test("HTML responses allow the inline styles the templates use", async () => {
    const res = await ctx.app.request("/");
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test("HSTS only appears over HTTPS or in production", async () => {
    const dev = await ctx.app.request("/api/health");
    expect(dev.headers.get("strict-transport-security")).toBeNull();

    const production = await createTestContext({
      APP_ENV: "production",
      APP_JWT_SECRET: "production-jwt-secret-long-enough",
      APP_KEY: "production-app-key-long-enough",
      APP_API_TOKEN: "production-api-token-long-enough",
      APP_AUTO_MIGRATE: "0",
    });

    const res = await production.app.request("/api/health");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=31536000");
  });

  test("headers can be disabled by configuration", async () => {
    const plain = await createTestContext({ SECURITY_HEADERS: "0" });
    const res = await plain.app.request("/api/health");

    expect(res.headers.get("x-frame-options")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBeNull();
  });
});

describe("body limit", () => {
  test("rejects a JSON body larger than MAX_BODY_BYTES with 413", async () => {
    const small = await createTestContext({ MAX_BODY_BYTES: "128" });
    const res = await small.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "a@b.c", password: "x".repeat(400) }),
    });

    expect(res.status).toBe(413);
    const body = (await res.json()) as {
      error: { message: string; details: { maxBytes: number } };
    };
    expect(body.error.message).toContain("exceeds");
    expect(body.error.details.maxBytes).toBe(128);
  });

  test("accepts bodies under the limit", async () => {
    const res = await ctx.app.request("/api/auth/login", {
      method: "POST",
      ...jsonRequest({ email: "missing@example.com", password: "secret" }),
    });

    expect(res.status).toBe(401);
  });

  test("multipart uploads are checked by the upload policy instead", async () => {
    const small = await createTestContext({ MAX_BODY_BYTES: "32" });
    const form = new FormData();
    form.set("file", new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }));

    const res = await small.app.request("/api/uploads", { method: "POST", body: form });

    // 401 because there is no token; the point is that it was not rejected with 413.
    expect(res.status).toBe(401);
  });
});

describe("CORS", () => {
  test("wildcard mirrors the caller", async () => {
    const res = await ctx.app.request("/api/health", {
      headers: { origin: "https://app.example.com" },
    });

    expect(res.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
  });

  test("explicit origins only echo allowed callers", async () => {
    const scoped = await createTestContext({
      CORS_ORIGINS: "https://app.example.com",
    });

    const allowed = await scoped.app.request("/api/health", {
      headers: { origin: "https://app.example.com" },
    });
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://app.example.com");

    const blocked = await scoped.app.request("/api/health", {
      headers: { origin: "https://evil.example" },
    });
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("preflight answers with the configured methods and headers", async () => {
    const res = await ctx.app.request("/api/uploads", {
      method: "OPTIONS",
      headers: {
        origin: "https://app.example.com",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization",
      },
    });

    expect(res.status).toBeLessThan(300);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase()).toContain(
      "authorization",
    );
  });
});
