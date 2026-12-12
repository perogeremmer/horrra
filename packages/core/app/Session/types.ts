/**
 * Session store contract (the analogue of session drivers in Laravel).
 *
 * A driver only has to store a JSON payload per session id, so the backend
 * can be swapped without changing `Session`:
 * - database  -> `sessions` table (Bun + Cloudflare D1)
 * - memory    -> in-process Map (test/dev)
 * - file      -> storage/framework/sessions (Bun)
 * - cache     -> Redis/KV/Upstash via the `CacheStore` adapter
 */
export type SessionPayload = Record<string, unknown>;

export interface SessionStore {
  readonly name: string;
  /** Null when there is nothing or it already expired (drivers clean up on read). */
  read(id: string): Promise<SessionPayload | null>;
  write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Session id: base64url, long enough that it cannot be guessed. */
export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{16,160}$/;

export function isSessionId(value: string | undefined | null): value is string {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}
