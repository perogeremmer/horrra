/**
 * Minimal dependency-free JWT built on WebCrypto (Bun and Cloudflare Workers).
 *
 * Supported algorithms: HMAC SHA-256/384/512 (HS256/HS384/HS512).
 * The `none` algorithm and non-HMAC algorithms are always rejected, so a token
 * cannot be forged by swapping the header.
 *
 * Usage:
 *   const token = await signJwt({ sub: "1", role: "admin" }, { secret, expiresInSeconds: 3600 });
 *   const { payload } = await verifyJwt(token, { secret });
 */
import {
  base64UrlDecode,
  base64UrlEncode,
  decodeBase64UrlText,
  textEncoder,
} from "@horrra/core/Support/encoding";

export type JwtAlgorithm = "HS256" | "HS384" | "HS512";

const HASHES: Record<JwtAlgorithm, "SHA-256" | "SHA-384" | "SHA-512"> = {
  HS256: "SHA-256",
  HS384: "SHA-384",
  HS512: "SHA-512",
};

const DEFAULT_ALGORITHMS: JwtAlgorithm[] = ["HS256"];

export type JwtErrorCode =
  | "malformed"
  | "unsupported_algorithm"
  | "invalid_signature"
  | "expired"
  | "not_yet_valid"
  | "invalid_issuer"
  | "invalid_audience"
  | "invalid_claim";

export class JwtError extends Error {
  constructor(
    readonly code: JwtErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "JwtError";
  }
}

export interface JwtHeader {
  alg: string;
  typ?: string;
  [key: string]: unknown;
}

export interface JwtPayload {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  iat?: number;
  jti?: string;
  [key: string]: unknown;
}

export interface JwtSignOptions {
  secret: string;
  algorithm?: JwtAlgorithm;
  /** Token lifetime in seconds. `exp` is filled in automatically. */
  expiresInSeconds?: number;
  issuer?: string;
  subject?: string;
  audience?: string | string[];
  /** Token only becomes valid after N seconds. */
  notBeforeSeconds?: number;
  jwtId?: string;
  issuedAt?: number;
}

export interface JwtVerifyOptions {
  secret: string;
  algorithms?: JwtAlgorithm[];
  issuer?: string;
  audience?: string | string[];
  /** Clock skew tolerance between servers, in seconds (default 0). */
  clockToleranceSeconds?: number;
}

export interface JwtVerified<TPayload extends JwtPayload = JwtPayload> {
  header: JwtHeader;
  payload: TPayload;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function assertSecret(secret: string): void {
  if (!secret) throw new JwtError("invalid_claim", "JWT secret is not set");
}

function encodeSegment(value: unknown): string {
  return base64UrlEncode(textEncoder.encode(JSON.stringify(value)));
}

function decodeSegment(segment: string): unknown {
  try {
    return JSON.parse(decodeBase64UrlText(segment));
  } catch {
    throw new JwtError("malformed", "Token segment is not valid JSON");
  }
}

async function importKey(
  algorithm: JwtAlgorithm,
  secret: string,
  usage: "sign" | "verify",
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: HASHES[algorithm] },
    false,
    [usage],
  );
}

async function signHmac(
  algorithm: JwtAlgorithm,
  secret: string,
  signingInput: string,
): Promise<string> {
  const key = await importKey(algorithm, secret, "sign");
  const signature = await crypto.subtle.sign("HMAC", key, textEncoder.encode(signingInput));
  return base64UrlEncode(new Uint8Array(signature));
}

async function verifyHmac(
  algorithm: JwtAlgorithm,
  secret: string,
  signingInput: string,
  signature: string,
): Promise<boolean> {
  const key = await importKey(algorithm, secret, "verify");
  const raw = base64UrlDecode(signature);
  return crypto.subtle.verify("HMAC", key, raw, textEncoder.encode(signingInput));
}

function isAlgorithm(value: unknown): value is JwtAlgorithm {
  return value === "HS256" || value === "HS384" || value === "HS512";
}

function audienceMatches(claim: string | string[] | undefined, expected: string | string[]): boolean {
  const expectedList = Array.isArray(expected) ? expected : [expected];
  const claimed = claim === undefined ? [] : Array.isArray(claim) ? claim : [claim];
  return expectedList.some((value) => claimed.includes(value));
}

export async function signJwt(
  payload: JwtPayload,
  options: JwtSignOptions,
): Promise<string> {
  assertSecret(options.secret);

  const algorithm = options.algorithm ?? "HS256";
  const issuedAt = options.issuedAt ?? nowSeconds();

  const claims: JwtPayload = { ...payload, iat: payload.iat ?? issuedAt };
  if (options.expiresInSeconds !== undefined) claims.exp = issuedAt + options.expiresInSeconds;
  if (options.issuer) claims.iss = options.issuer;
  if (options.subject) claims.sub = options.subject;
  if (options.audience) claims.aud = options.audience;
  if (options.notBeforeSeconds !== undefined) claims.nbf = issuedAt + options.notBeforeSeconds;
  if (options.jwtId) claims.jti = options.jwtId;

  const header: JwtHeader = { alg: algorithm, typ: "JWT" };
  const signingInput = `${encodeSegment(header)}.${encodeSegment(claims)}`;
  const signature = await signHmac(algorithm, options.secret, signingInput);

  return `${signingInput}.${signature}`;
}

/** Verify signature + standard claims. Throws `JwtError` on failure. */
export async function verifyJwt<TPayload extends JwtPayload = JwtPayload>(
  token: string,
  options: JwtVerifyOptions,
): Promise<JwtVerified<TPayload>> {
  assertSecret(options.secret);

  if (typeof token !== "string") throw new JwtError("malformed", "Token must be a string");

  const segments = token.split(".");
  if (segments.length !== 3) {
    throw new JwtError("malformed", "JWT must consist of 3 segments");
  }

  const [headerSegment, payloadSegment, signature] = segments as [string, string, string];
  const header = decodeSegment(headerSegment);
  if (!header || typeof header !== "object" || Array.isArray(header)) {
    throw new JwtError("malformed", "Invalid token header");
  }

  const parsedHeader = header as JwtHeader;
  const allowed = options.algorithms ?? DEFAULT_ALGORITHMS;

  if (!isAlgorithm(parsedHeader.alg) || !allowed.includes(parsedHeader.alg)) {
    throw new JwtError(
      "unsupported_algorithm",
      `Token algorithm "${String(parsedHeader.alg)}" is not supported`,
    );
  }

  const valid = await verifyHmac(
    parsedHeader.alg,
    options.secret,
    `${headerSegment}.${payloadSegment}`,
    signature,
  );
  if (!valid) throw new JwtError("invalid_signature", "Signature mismatch");

  const payload = decodeSegment(payloadSegment);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new JwtError("malformed", "Invalid token payload");
  }

  const parsedPayload = payload as JwtPayload;
  const tolerance = options.clockToleranceSeconds ?? 0;
  const now = nowSeconds();

  if (typeof parsedPayload.exp === "number" && now > parsedPayload.exp + tolerance) {
    throw new JwtError("expired", "Token has expired");
  }
  if (typeof parsedPayload.nbf === "number" && now + tolerance < parsedPayload.nbf) {
    throw new JwtError("not_yet_valid", "Token is not active yet");
  }
  if (options.issuer !== undefined && parsedPayload.iss !== options.issuer) {
    throw new JwtError("invalid_issuer", "Token issuer does not match");
  }
  if (
    options.audience !== undefined &&
    !audienceMatches(parsedPayload.aud, options.audience)
  ) {
    throw new JwtError("invalid_audience", "Token audience does not match");
  }

  return { header: parsedHeader, payload: parsedPayload as TPayload };
}

/** Read header + payload without verifying the signature (debug/logging only). */
export function decodeJwt(token: string): JwtVerified | null {
  const segments = token.split(".");
  if (segments.length !== 3) return null;

  try {
    const header = decodeSegment(segments[0] as string) as JwtHeader;
    const payload = decodeSegment(segments[1] as string) as JwtPayload;
    return { header, payload };
  } catch {
    return null;
  }
}

export function isJwtError(error: unknown): error is JwtError {
  return error instanceof JwtError;
}
