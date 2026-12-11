/**
 * Password hashing berbasis WebCrypto (PBKDF2-HMAC-SHA256), tersedia di
 * Bun maupun Cloudflare Workers tanpa dependency.
 *
 * Format tersimpan:
 *   pbkdf2$<iterations>$<salt base64url>$<hash base64url>
 *
 * Hash lama (sha256 hex polos) masih bisa diverifikasi lewat `verifyPassword`,
 * lalu bisa di-upgrade dengan `needsRehash` + `hashPassword` saat login.
 */
import { base64UrlDecode, base64UrlEncode, randomToken, textEncoder, timingSafeEqual } from "./encoding";

const PREFIX = "pbkdf2";
const DEFAULT_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;
const LEGACY_SHA256 = /^[0-9a-f]{64}$/i;

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    KEY_BITS,
  );

  return new Uint8Array(bits);
}

/** Hash password baru. Iterasi bisa dinaikkan tanpa memecahkan hash lama. */
export async function hashPassword(
  password: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<string> {
  if (password.length === 0) throw new Error("Password tidak boleh kosong");

  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const hash = await derive(password, salt, iterations);

  return `${PREFIX}$${iterations}$${base64UrlEncode(salt)}$${base64UrlEncode(hash)}`;
}

/**
 * Verifikasi password terhadap hash tersimpan.
 * Mendukung format PBKDF2 dan hash sha256 hex legacy.
 */
export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  if (!stored) return false;

  if (stored.startsWith(`${PREFIX}$`)) {
    const [, iterationsRaw, saltRaw, hashRaw] = stored.split("$");
    const iterations = Number(iterationsRaw);

    if (!iterationsRaw || !saltRaw || !hashRaw) return false;
    if (!Number.isInteger(iterations) || iterations <= 0) return false;

    try {
      const expected = base64UrlDecode(hashRaw);
      const actual = await derive(password, base64UrlDecode(saltRaw), iterations);
      return timingSafeEqual(base64UrlEncode(actual), base64UrlEncode(expected));
    } catch {
      return false;
    }
  }

  if (LEGACY_SHA256.test(stored)) {
    return timingSafeEqual(await sha256(password), stored.toLowerCase());
  }

  return false;
}

/** True bila hash tersimpan memakai format lama dan sebaiknya di-upgrade. */
export function needsRehash(stored: string | null | undefined): boolean {
  if (!stored) return true;
  if (!stored.startsWith(`${PREFIX}$`)) return true;

  const iterations = Number(stored.split("$")[1]);
  return !Number.isInteger(iterations) || iterations < DEFAULT_ITERATIONS;
}

/** Password acak untuk seed/demo. */
export function randomPassword(length = 24): string {
  return randomToken(length).slice(0, length);
}

export const PASSWORD_ITERATIONS = DEFAULT_ITERATIONS;
