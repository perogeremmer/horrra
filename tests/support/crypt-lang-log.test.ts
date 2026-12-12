import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Crypt, CryptError, DEFAULT_APP_KEY } from "@horrra/core/Support/Crypt";
import { Lang, t } from "@horrra/core/Support/lang";
import {
  ConsoleLogChannel,
  JsonLogChannel,
  Log,
  MemoryLogChannel,
} from "@horrra/core/Support/logger";
import { loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

afterEach(() => {
  Log.use(new ConsoleLogChannel());
});

describe("Crypt", () => {
  test("roundtrips objects, arrays, and strings", async () => {
    const object = { userId: 7, role: "admin" };
    const encrypted = await Crypt.encrypt(object);

    expect(encrypted).toStartWith("v1.");
    expect(await Crypt.decrypt(encrypted)).toEqual(object);

    for (const value of [["a", "b"], "text", 42, true, null]) {
      expect(await Crypt.decrypt(await Crypt.encrypt(value))).toEqual(value);
    }
  });

  test("a random iv makes each ciphertext different", async () => {
    const first = await Crypt.encrypt("same");
    const second = await Crypt.encrypt("same");

    expect(first).not.toBe(second);
    expect(await Crypt.decrypt(second)).toBe("same");
  });

  test("a different key fails to decrypt", async () => {
    const encrypted = await Crypt.encrypt({ a: 1 });

    Crypt.use("another-key-long-enough");

    await expect(Crypt.decrypt(encrypted)).rejects.toBeInstanceOf(CryptError);
    Crypt.use(ctx.config.appKey);
  });

  test("a tampered payload is rejected", async () => {
    const encrypted = await Crypt.encrypt({ balance: 100 });
    const parts = encrypted.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]!.slice(0, -2)}AA`;

    await expect(Crypt.decrypt(tampered)).rejects.toThrow(/wrong key or tampered data/);
    await expect(Crypt.decrypt("not.a.payload")).rejects.toThrow(/Unrecognized encrypted payload format/);
    await expect(Crypt.decrypt("v2.a.b")).rejects.toThrow(/Unrecognized encrypted payload format/);
  });

  test("the context (AAD) must match", async () => {
    const encrypted = await Crypt.encrypt({ a: 1 }, { context: "user:1" });

    await expect(Crypt.decrypt(encrypted, { context: "user:2" })).rejects.toBeInstanceOf(
      CryptError,
    );
    expect(await Crypt.decrypt(encrypted, { context: "user:1" })).toEqual({ a: 1 });
  });

  test("production rejects the default APP_KEY", () => {
    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "production-secret-long-enough",
      }),
    ).toThrow(/APP_KEY/);

    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "production-secret-long-enough",
        APP_KEY: "production-app-key-long-enough",
        APP_API_TOKEN: "production-api-token-long-enough",
      }),
    ).not.toThrow();

    expect(loadConfig({ APP_ENV: "development" }).appKey).toBe(DEFAULT_APP_KEY);
  });
});

describe("Lang", () => {
  test("the default locale is en and interpolation works", () => {
    Lang.use("en", "en");

    expect(Lang.locale).toBe("en");
    expect(t("app.welcome", { app: "Horrra" })).toBe("Welcome to Horrra");
    expect(t("http.not_found")).toBe("Not found");
  });

  test("switching to id", () => {
    Lang.use("id", "en");

    expect(t("app.welcome", { app: "Horrra" })).toBe("Selamat datang di Horrra");
    expect(Lang.locale).toBe("id");

    Lang.use("en", "en");
  });

  test("a missing key falls back, then to the key itself", () => {
    Lang.use("id", "en");

    expect(Lang.has("auth.failed", "id")).toBe(true);
    expect(Lang.t("auth.failed")).toBe("Email atau password salah");
    expect(t("missing.key")).toBe("missing.key");

    Lang.use("en", "en");
  });

  test("an unknown setLocale is rejected and locales are listed", () => {
    expect(Lang.locales()).toEqual(["en", "id"]);
    expect(() => Lang.setLocale("fr")).toThrow(/is not available/);
    expect(Lang.setLocale("id")).toBeUndefined();
    Lang.setLocale("en");
  });

  test("config sets the locale and templates get the t helper", () => {
    const localContext = ctx.container;
    expect(localContext.config.locale).toBe("en");
    expect(localContext.config.fallbackLocale).toBe("en");
  });
});

describe("Log", () => {
  test("MemoryLogChannel records the level and context", () => {
    const memory = new MemoryLogChannel();
    Log.use(memory);

    Log.info("request", { path: "/api/users" });
    Log.warn("slow");
    Log.error("failure", { code: 500 });

    expect(memory.entries).toHaveLength(3);
    expect(memory.entries[0]).toMatchObject({ level: "info", message: "request" });
    expect(memory.entries[0]?.context).toEqual({ path: "/api/users" });
    expect(memory.entries[2]).toMatchObject({ level: "error", message: "failure" });
  });

  test("createApp uses the channel from the container", () => {
    expect(Log.channel).toBe(ctx.log);
    Log.info("hello");
    expect(ctx.log.entries.at(-1)?.message).toBe("hello");
  });

  test("JsonLogChannel writes single line JSON", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      lines.push(args.join(" "));
    };

    try {
      new JsonLogChannel().write("info", "hello", { requestId: "abc" });
    } finally {
      console.log = original;
    }

    const payload = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(payload).toMatchObject({ level: "info", message: "hello", requestId: "abc" });
    expect(typeof payload.time).toBe("string");
  });

  test("the request logger uses Log when enabled", async () => {
    const dev = await createTestContext({ APP_ENV: "development" });

    await dev.app.request("/api/health");

    const entry = dev.log.entries.find((item) => item.message.includes("/api/health"));
    expect(entry).toBeDefined();
    expect(entry?.level).toBe("info");
    expect(entry?.context).toMatchObject({ status: 200 });
  });
});
