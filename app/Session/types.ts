/**
 * Kontrak session store (analog driver session di Laravel).
 *
 * Driver cukup menyimpan payload JSON per session id, sehingga backend bisa
 * ditukar tanpa mengubah `Session`:
 * - database  -> tabel `sessions` (Bun + Cloudflare D1)
 * - memory    -> Map di proses (test/dev)
 * - file      -> storage/framework/sessions (Bun)
 * - cache     -> Redis/KV/Upstash lewat adapter `CacheStore`
 */
export type SessionPayload = Record<string, unknown>;

export interface SessionStore {
  readonly name: string;
  /** Null bila tidak ada atau sudah kedaluwarsa (driver yang membersihkan). */
  read(id: string): Promise<SessionPayload | null>;
  write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Id session: base64url, cukup panjang supaya tidak bisa ditebak. */
export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{16,160}$/;

export function isSessionId(value: string | undefined | null): value is string {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}
