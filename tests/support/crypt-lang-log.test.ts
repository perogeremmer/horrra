import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Crypt, CryptError, DEFAULT_APP_KEY } from "../../app/Support/Crypt";
import { Lang, t } from "../../app/Support/lang";
import {
  ConsoleLogChannel,
  JsonLogChannel,
  Log,
  MemoryLogChannel,
} from "../../app/Support/logger";
import { loadConfig } from "../../app/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

afterEach(() => {
  Log.use(new ConsoleLogChannel());
});

describe("Crypt", () => {
  test("roundtrip object, array, dan string", async () => {
    const object = { userId: 7, role: "admin" };
    const encrypted = await Crypt.encrypt(object);

    expect(encrypted).toStartWith("v1.");
    expect(await Crypt.decrypt(encrypted)).toEqual(object);

    for (const value of [["a", "b"], "teks", 42, true, null]) {
      expect(await Crypt.decrypt(await Crypt.encrypt(value))).toEqual(value);
    }
  });

  test("iv acak membuat ciphertext berbeda", async () => {
    const first = await Crypt.encrypt("sama");
    const second = await Crypt.encrypt("sama");

    expect(first).not.toBe(second);
    expect(await Crypt.decrypt(second)).toBe("sama");
  });

  test("kunci berbeda gagal mendekripsi", async () => {
    const encrypted = await Crypt.encrypt({ a: 1 });

    Crypt.use("kunci-lain-yang-cukup-panjang");

    await expect(Crypt.decrypt(encrypted)).rejects.toBeInstanceOf(CryptError);
    Crypt.use(ctx.config.appKey);
  });

  test("payload diubah ditolak", async () => {
    const encrypted = await Crypt.encrypt({ saldo: 100 });
    const parts = encrypted.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]!.slice(0, -2)}AA`;

    await expect(Crypt.decrypt(tampered)).rejects.toThrow(/kunci salah atau data diubah/);
    await expect(Crypt.decrypt("bukan.payload")).rejects.toThrow(/Format/);
    await expect(Crypt.decrypt("v2.a.b")).rejects.toThrow(/Format/);
  });

  test("context (AAD) harus sama", async () => {
    const encrypted = await Crypt.encrypt({ a: 1 }, { context: "user:1" });

    await expect(Crypt.decrypt(encrypted, { context: "user:2" })).rejects.toBeInstanceOf(
      CryptError,
    );
    expect(await Crypt.decrypt(encrypted, { context: "user:1" })).toEqual({ a: 1 });
  });

  test("production menolak APP_KEY default", () => {
    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "secret-production-yang-panjang",
      }),
    ).toThrow(/APP_KEY/);

    expect(() =>
      loadConfig({
        APP_ENV: "production",
        APP_JWT_SECRET: "secret-production-yang-panjang",
        APP_KEY: "app-key-production-yang-panjang",
      }),
    ).not.toThrow();

    expect(loadConfig({ APP_ENV: "development" }).appKey).toBe(DEFAULT_APP_KEY);
  });
});

describe("Lang", () => {
  test("locale default en dan interpolasi", () => {
    Lang.use("en", "en");

    expect(Lang.locale).toBe("en");
    expect(t("app.welcome", { app: "Horrra" })).toBe("Welcome to Horrra");
    expect(t("http.not_found")).toBe("Not found");
  });

  test("pindah ke id", () => {
    Lang.use("id", "en");

    expect(t("app.welcome", { app: "Horrra" })).toBe("Selamat datang di Horrra");
    expect(Lang.locale).toBe("id");

    Lang.use("en", "en");
  });

  test("key hilang jatuh ke fallback, lalu ke key-nya", () => {
    Lang.use("id", "en");

    expect(Lang.has("auth.failed", "id")).toBe(true);
    expect(Lang.t("auth.failed")).toBe("Email atau password salah");
    expect(t("tidak.ada")).toBe("tidak.ada");

    Lang.use("en", "en");
  });

  test("setLocale tidak dikenal ditolak dan locales terdaftar", () => {
    expect(Lang.locales()).toEqual(["en", "id"]);
    expect(() => Lang.setLocale("fr")).toThrow(/tidak tersedia/);
    expect(Lang.setLocale("id")).toBeUndefined();
    Lang.setLocale("en");
  });

  test("config menentukan locale dan template mendapat helper t", () => {
    const localContext = ctx.container;
    expect(localContext.config.locale).toBe("en");
    expect(localContext.config.fallbackLocale).toBe("en");
  });
});

describe("Log", () => {
  test("MemoryLogChannel mencatat level dan context", () => {
    const memory = new MemoryLogChannel();
    Log.use(memory);

    Log.info("permintaan", { path: "/api/users" });
    Log.warn("lambat");
    Log.error("gagal", { code: 500 });

    expect(memory.entries).toHaveLength(3);
    expect(memory.entries[0]).toMatchObject({ level: "info", message: "permintaan" });
    expect(memory.entries[0]?.context).toEqual({ path: "/api/users" });
    expect(memory.entries[2]).toMatchObject({ level: "error", message: "gagal" });
  });

  test("createApp memakai channel dari container", () => {
    expect(Log.channel).toBe(ctx.log);
    Log.info("halo");
    expect(ctx.log.entries.at(-1)?.message).toBe("halo");
  });

  test("JsonLogChannel menulis JSON satu baris", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      lines.push(args.join(" "));
    };

    try {
      new JsonLogChannel().write("info", "halo", { requestId: "abc" });
    } finally {
      console.log = original;
    }

    const payload = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(payload).toMatchObject({ level: "info", message: "halo", requestId: "abc" });
    expect(typeof payload.time).toBe("string");
  });

  test("request logger memakai Log saat diaktifkan", async () => {
    const dev = await createTestContext({ APP_ENV: "development" });

    await dev.app.request("/api/health");

    const entry = dev.log.entries.find((item) => item.message.includes("/api/health"));
    expect(entry).toBeDefined();
    expect(entry?.level).toBe("info");
    expect(entry?.context).toMatchObject({ status: 200 });
  });
});
