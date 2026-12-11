/**
 * Kontrak penyimpanan hitungan rate limit.
 *
 * Hanya dua method supaya backend mudah ditukar:
 * - memory   -> Map (test/dev)
 * - database -> tabel `rate_limits` (bun:sqlite + D1)
 * - custom   -> cache/KV: implementasikan `hit()` dengan INCR + TTL
 */
export interface RateLimitHit {
  /** Jumlah request pada jendela waktu saat ini (termasuk yang baru masuk). */
  count: number;
  /** Kapan jendela berakhir; setelah itu hitungan mulai dari nol. */
  resetAt: Date;
}

export interface RateLimitStore {
  readonly name: string;
  /** Naikkan hitungan untuk `key`, mulai jendela baru bila sudah kedaluwarsa. */
  hit(key: string, windowSeconds: number): Promise<RateLimitHit>;
}

export const RATE_LIMIT_KEY_PATTERN = /^[A-Za-z0-9:_./-]{1,200}$/;

export function assertRateLimitKey(key: string): string {
  if (!RATE_LIMIT_KEY_PATTERN.test(key)) {
    throw new Error(`Rate limit key tidak valid: "${key}"`);
  }
  return key;
}
