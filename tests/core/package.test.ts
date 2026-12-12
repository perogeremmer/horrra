/**
 * Guards the `@horrra/core` wiring: the template must consume the framework
 * from the package, and the package must resolve to the workspace copy during
 * development instead of a stale duplicate.
 */
import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import {
  base64UrlDecode,
  base64UrlEncode,
  decodeBase64UrlText,
  encodeBase64UrlText,
  randomToken,
  timingSafeEqual,
} from "@horrra/core/Support/encoding";
import { hashPassword, sha256, verifyPassword } from "@horrra/core/Support/hash";
import { HttpError } from "@horrra/core/Support/HttpError";

describe("@horrra/core", () => {
  test("resolves to the workspace package", () => {
    const require = createRequire(import.meta.url);
    const resolved = require.resolve("@horrra/core/package.json");

    expect(resolved).toContain("packages/core");
    expect(resolved).not.toContain("node_modules/@horrra/core/node_modules");
  });

  test("nothing under app/ reaches into a moved module with a relative path", async () => {
    const { readdir } = await import("node:fs/promises");
    const root = new URL("../../app/", import.meta.url);

    async function files(dir: URL): Promise<URL[]> {
      const found: URL[] = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
        if (entry.isDirectory()) found.push(...(await files(child)));
        else if (entry.name.endsWith(".ts")) found.push(child);
      }
      return found;
    }

    const moved = [
      "Support",
      "Database",
      "Storage",
      "Session",
      "Cache",
      "RateLimit",
      "Views",
      "Mail",
      "Queue",
      "Notifications",
    ];
    const offenders: string[] = [];

    for (const file of await files(root)) {
      const source = await readFile(file, "utf8");
      for (const module of moved) {
        if (new RegExp(`from "\\.\\..*\\b${module}/`).test(source)) offenders.push(file.pathname);
      }
    }

    expect(offenders).toEqual([]);
  });

  test("translation catalogs are owned by the app and registered at boot", async () => {
    const catalog = await readFile(new URL("../../app/Lang/en.ts", import.meta.url), "utf8");
    expect(catalog).toContain("export const en");

    const { catalogs } = await import("../../app/Lang");
    expect(Object.keys(catalogs).sort()).toEqual(["en", "id"]);

    const lang = await import("@horrra/core/Support/lang");
    lang.registerCatalogs(catalogs);
    expect(lang.Lang.locales()).toEqual(["en", "id"]);
    expect(lang.t("auth.failed")).toBeString();
  });

  test("encoding helpers round trip", () => {
    const bytes = new TextEncoder().encode("horrra");
    expect(base64UrlDecode(base64UrlEncode(bytes))).toEqual(bytes);
    expect(decodeBase64UrlText(encodeBase64UrlText("halo"))).toBe("halo");

    const token = randomToken(24);
    expect(token).toHaveLength(32);
    expect(timingSafeEqual(token, token)).toBe(true);
    expect(timingSafeEqual(token, randomToken(24))).toBe(false);
  });

  test("password hashing works through the package", async () => {
    const stored = await hashPassword("secret", 1_000);

    expect(stored.startsWith("pbkdf2$")).toBe(true);
    expect(await verifyPassword("secret", stored)).toBe(true);
    expect(await verifyPassword("wrong", stored)).toBe(false);
    expect(await sha256("horrra")).toHaveLength(64);
  });

  test("HttpError exposes its status", () => {
    const error = new HttpError(401, "Not logged in", { field: "token" });

    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(401);
    expect(error.details).toEqual({ field: "token" });
  });
});
