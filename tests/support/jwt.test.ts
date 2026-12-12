import { describe, expect, test } from "bun:test";
import {
  decodeJwt,
  isJwtError,
  JwtError,
  signJwt,
  verifyJwt,
  type JwtAlgorithm,
} from "@horrra/core/Support/jwt";
import { timingSafeEqual } from "@horrra/core/Support/encoding";

const SECRET = "test-secret-please-change-me-32-bytes";

/** Example token from jwt.io (HS256, secret "your-256-bit-secret"). */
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

  test("accepts the jwt.io reference token", async () => {
    const { payload } = await verifyJwt(JWT_IO_TOKEN, {
      secret: "your-256-bit-secret",
    });

    expect(payload.sub).toBe("1234567890");
    expect(payload.name).toBe("John Doe");
  });

  test("HS384 and HS512", async () => {
    for (const algorithm of ["HS256", "HS384", "HS512"] as JwtAlgorithm[]) {
      const token = await signJwt({ sub: "1" }, { secret: SECRET, algorithm });
      const { header } = await verifyJwt(token, { secret: SECRET, algorithms: [algorithm] });
      expect(header.alg).toBe(algorithm);
    }
  });

  test("an invalid signature is rejected", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET });

    expect(() => verifyJwt(token, { secret: "another-secret-long-enough" })).toThrow(
      /Signature/,
    );
  });

  test("a tampered payload is rejected", async () => {
    const token = await signJwt({ sub: "1", role: "user" }, { secret: SECRET });
    const [header, , signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "1", role: "admin" })).toString(
      "base64url",
    );

    expect(() =>
      verifyJwt(`${header}.${forgedPayload}.${signature}`, { secret: SECRET }),
    ).toThrow(/Signature/);
  });

  test("alg none is rejected", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "1" })).toString("base64url");

    try {
      await verifyJwt(`${header}.${payload}.`, { secret: SECRET });
      throw new Error("this should have failed");
    } catch (error) {
      expect(isJwtError(error)).toBe(true);
      expect((error as JwtError).code).toBe("unsupported_algorithm");
    }
  });

  test("the algorithm must be allowed by the caller", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, algorithm: "HS512" });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({
      code: "unsupported_algorithm",
    });
  });

  test("expired token", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, expiresInSeconds: -10 });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({ code: "expired" });
    // the clock skew tolerance accepts it
    await expect(
      verifyJwt(token, { secret: SECRET, clockToleranceSeconds: 60 }),
    ).resolves.toBeTruthy();
  });

  test("nbf in the future", async () => {
    const token = await signJwt({ sub: "1" }, { secret: SECRET, notBeforeSeconds: 60 });

    await expect(verifyJwt(token, { secret: SECRET })).rejects.toMatchObject({
      code: "not_yet_valid",
    });
  });

  test("issuer and audience are validated", async () => {
    const token = await signJwt(
      { sub: "1", aud: ["api", "web"] },
      { secret: SECRET, issuer: "horrra" },
    );

    await expect(
      verifyJwt(token, { secret: SECRET, issuer: "horrra", audience: "api" }),
    ).resolves.toBeTruthy();
    await expect(
      verifyJwt(token, { secret: SECRET, issuer: "other" }),
    ).rejects.toMatchObject({ code: "invalid_issuer" });
    await expect(
      verifyJwt(token, { secret: SECRET, audience: "mobile" }),
    ).rejects.toMatchObject({ code: "invalid_audience" });
  });

  test("the audience option fills the claim when the payload has none", async () => {
    const token = await signJwt(
      { sub: "1" },
      { secret: SECRET, issuer: "horrra", audience: "mobile" },
    );

    const { payload } = await verifyJwt(token, { secret: SECRET, audience: "mobile" });
    expect(payload.aud).toBe("mobile");
  });

  test("malformed token", async () => {
    await expect(verifyJwt("not.a.token", { secret: SECRET })).rejects.toMatchObject({
      code: "malformed",
    });
    await expect(verifyJwt("a.b.c", { secret: SECRET })).rejects.toMatchObject({
      code: "malformed",
    });
  });

  test("an empty secret is rejected", async () => {
    await expect(signJwt({ sub: "1" }, { secret: "" })).rejects.toBeInstanceOf(JwtError);
  });
});

describe("decodeJwt", () => {
  test("reads the claims without verifying", async () => {
    const token = await signJwt({ sub: "9", email: "a@b.c" }, { secret: SECRET });
    const decoded = decodeJwt(token);

    expect(decoded?.payload.sub).toBe("9");
    expect(decoded?.payload.email).toBe("a@b.c");
    expect(decodeJwt("broken")).toBeNull();
  });
});

describe("timingSafeEqual", () => {
  test("compares strings correctly", () => {
    expect(timingSafeEqual("secret", "secret")).toBe(true);
    expect(timingSafeEqual("secret", "secreu")).toBe(false);
    expect(timingSafeEqual("short", "longer")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});
