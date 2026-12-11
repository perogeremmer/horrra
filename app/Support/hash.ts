/**
 * Hash password contoh memakai WebCrypto (tersedia di Bun & Workers).
 * Untuk produksi tetap disarankan bcrypt/argon2 via service terpisah.
 */
export async function sha256(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
