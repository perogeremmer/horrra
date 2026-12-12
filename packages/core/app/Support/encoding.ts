/**
 * Encoding helpers shared across features (JWT, passwords, sessions, uploads).
 * Everything is based on WebCrypto/Web APIs so it runs on Bun and Cloudflare
 * Workers without extra dependencies.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Uint8Array -> base64url without padding (JWT segment format). */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url (with or without padding) -> Uint8Array. */
export function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function encodeBase64UrlText(value: string): string {
  return base64UrlEncode(encoder.encode(value));
}

export function decodeBase64UrlText(value: string): string {
  return decoder.decode(base64UrlDecode(value));
}

/** Secure random token (32 bytes by default) for session ids or similar. */
export function randomToken(bytes = 32): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return base64UrlEncode(buffer);
}

/**
 * Constant-time comparison for secret strings (the length is masked too).
 * Used for JWT signatures, API tokens, and legacy password hashes.
 */
export function timingSafeEqual(left: string, right: string): boolean {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let index = 0; index < length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }

  return difference === 0;
}

export const textEncoder = encoder;
export const textDecoder = decoder;
