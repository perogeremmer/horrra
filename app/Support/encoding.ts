/**
 * Helper encoding yang dipakai lintas fitur (JWT, password, session, upload).
 * Semua berbasis WebCrypto/Web API supaya jalan di Bun dan Cloudflare Workers
 * tanpa dependency tambahan.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Uint8Array -> base64url tanpa padding (format segmen JWT). */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url (dengan atau tanpa padding) -> Uint8Array. */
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

/** Token acak aman (default 32 byte) untuk session id atau sejenisnya. */
export function randomToken(bytes = 32): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return base64UrlEncode(buffer);
}

/**
 * Perbandingan waktu-konstan untuk string rahasia (panjang ikut disamarkan).
 * Dipakai untuk signature JWT, token API, dan hash password legacy.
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
