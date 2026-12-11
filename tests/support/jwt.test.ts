import { describe, expect, test } from "bun:test";
import {
  decodeJwt,
  isJwtError,
  JwtError,
  signJwt,
  verifyJwt,
  type JwtAlgorithm,
} from "../../app/Support/jwt";
import { timingSafeEqual } from "../../app/Support/encoding";

const SECRET = "test-secret-please-change-me-32-bytes";

/** Token contoh dari jwt.io (HS256, secret "your-256-bit-secret"). */
const JWT_IO_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
  "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ." +
  "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("signJwt / verifyJwt", () => {
  test("roundtrip HS256", async () => {
    const token = await signJwt(
      { sub: "42", role: "admin" },
      { secret: SECRET, issuer: "horrra", expiresInSeconds: 60 },
    );

    const { header, payload } = await verifyJwt(token, { secret: SECRET, issuer: "horrra" });

    expect(header.alg).toBe("HS256");
    expect(payload.sub).toBe("42");
    expect(payload.role).toBe("admin");
    expect(payload.iss).toBe("horrra");
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(typeof payload.iat).toBe("number");
  });

  test("menerima token referensi jwt.io", async () => {
    const { payload } = await verifyJwt(JWT_IO_TOKEN, {
      secret: "your-256-bit-secret",
    });

    expect(payload.sub).toBe("1234567890");
    expect(payload.name).toBe("John Doe");
  });

  test("HS384 dan HS512", async () => {
    for (const algorithm of ["HS256", "HS384", "HS512"] as JwtAlgorithm[]) {
      const token = await signJwt({ sub: "1" }, { secret: SECRET, algorithm });
      const { header } = await verifyJwt(token, { secret: SECRET, algorithms: [algorithm] });
      expect(header.alg).toBe(algorithm);
    }
  });

  test("signature salah ditolak", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET });

    expect(() => verifyJwt(token, { secret: "secret-lain-yang-cukup-panjang" })).toThrow(
      /Signature/,
    );
  });

  test("payload diubah ditolak", async () => {
    const token = await signJwt({ sub: "1", role: "user" }, { secret: SECRET });
    const [header, , signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "1", role: "admin" })).toString(
      "base64url",
    );

    expect(() =>
      verifyJwt(`${header}.${forgedPayload}.${signature}`, { secret: SECRET }),
    ).toThrow(/Signature/);
  });

  test("alg none ditolak", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "1" })).toString("base64url");

    try {
      await verifyJwt(`${header}.${payload}.`, { secret: SECRET });
      throw new Error("harusnya gagal");
    } catch (error) {
      expect(isJwtError(error)).toBe(true);
      expect((error as JwtError).code).toBe("unsupported_algorithm");
    }
  });

  test("algoritma harus diizinkan pemanggil", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, algorithm: "HS512" });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({
      code: "unsupported_algorithm",
    });
  });

  test("token kedaluwarsa", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, expiresInSeconds: -10 });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({ code: "expired" });
    // toleransi clock skew bisa menerimanya
    await expect(
      verifyJwt(token, { secret: SECRET, clockToleranceSeconds: 60 }),
    ).resolves.toBeTruthy();
  });

  test("nbf di masa depan", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, notBeforeSeconds: 60 });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({
      code: "not_yet_valid",
    });
  });

  test("issuer dan audience divalidasi", async () => {
    const token = await signJwt(
      { sub: "1", aud: ["api", "web"] },
      { secret: SECRET, issuer: "horrra" },
    );

    await expect(
      verifyJwt(token, { secret: SECRET, issuer: "horrra", audience: "api" }),
    ).resolves.toBeTruthy();
    await expect(
      verifyJwt(token, { secret: SECRET, issuer: "lain" }),
    ).rejects.toMatchObject({ code: "invalid_issuer" });
    await expect(
      verifyJwt(token, { secret: SECRET, audience: "mobile" }),
    ).rejects.toMatchObject({ code: "invalid_audience" });
  });

  test("opsi audience mengisi klaim bila payload belum punya", async () => {
    const token = await signJwt(
      { sub: "1" },
      { secret: SECRET, issuer: "horrra", audience: "mobile" },
    );

    const { payload } = await verifyJwt(token, { secret: SECRET, audience: "mobile" });
    expect(payload.aud).toBe("mobile");
  });

  test("format token rusak", async () => {
    await expect(verifyJwt("bukan.token", { secret: SECRET })).rejects.toMatchObject({
      code: "malformed",
    });
    await expect(verifyJwt("a.b.c", { secret: SECRET })).rejects.toMatchObject({
      code: "malformed",
    });
  });

  test("secret kosong ditolak", async () => {
    await expect(signJwt({ sub: "1" }, { secret: "" })).rejects.toBeInstanceOf(JwtError);
  });
});

describe("decodeJwt", () => {
  test("membaca klaim tanpa verifikasi", async () => {
    const token = await signJwt({ sub: "9", email: "a@b.c" }, { secret: SECRET });
    const decoded = decodeJwt(token);

    expect(decoded?.payload.sub).toBe("9");
    expect(decoded?.payload.email).toBe("a@b.c");
    expect(decodeJwt("rusak")).toBeNull();
  });
});

describe("timingSafeEqual", () => {
  test("membandingkan string dengan benar", () => {
    expect(timingSafeEqual("rahasia", "rahasia")).toBe(true);
    expect(timingSafeEqual("rahasia", "rahasib")).toBe(false);
    expect(timingSafeEqual("pendek", "lebih-panjang")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});
