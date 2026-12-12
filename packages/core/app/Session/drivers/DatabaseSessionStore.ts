import { Database } from "@horrra/core/Database/Database";
import type { SessionPayload, SessionStore } from "../types";

interface SessionRow {
  payload: string;
  expires_at: string;
}

/**
 * Default session driver: the `sessions` table.
 * Portable between `bun:sqlite` (dev) and Cloudflare D1 (production).
 */
export class DatabaseSessionStore implements SessionStore {
  readonly name = "database";

  constructor(private readonly now: () => number = Date.now) {}

  async read(id: string): Promise<SessionPayload | null> {
    const row = await Database.first<SessionRow>(
      "SELECT payload, expires_at FROM sessions WHERE id = ? LIMIT 1",
      [id],
    );

    if (!row) return null;

    if (new Date(row.expires_at).getTime() <= this.now()) {
      await this.delete(id);
      return null;
    }

    try {
      const parsed = JSON.parse(row.payload) as SessionPayload;
      return typeof parsed === "object" && parsed !== null ? parsed : null;
    } catch {
      await this.delete(id);
      return null;
    }
  }

  async write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void> {
    const now = new Date(this.now()).toISOString();

    await Database.execute(
      `INSERT INTO sessions (id, payload, expires_at, last_activity)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         payload = excluded.payload,
         expires_at = excluded.expires_at,
         last_activity = excluded.last_activity`,
      [id, JSON.stringify(payload), expiresAt.toISOString(), now],
    );
  }

  async delete(id: string): Promise<void> {
    await Database.execute("DELETE FROM sessions WHERE id = ?", [id]);
  }

  /** Session ids belonging to a user, read from the stored payload. */
  async listForUser(userId: number | string): Promise<string[]> {
    const rows = await Database.raw<{ id: string; payload: string }>(
      "SELECT id, payload FROM sessions",
    );

    return rows
      .filter((row) => {
        try {
          const parsed = JSON.parse(row.payload) as { data?: { user_id?: unknown } };
          return Number(parsed.data?.user_id) === Number(userId);
        } catch {
          return false;
        }
      })
      .map((row) => row.id);
  }

  /** Log every device out for a user, keeping `exceptId` (the current one). */
  async deleteForUser(userId: number | string, exceptId?: string): Promise<number> {
    const ids = await this.listForUser(userId);
    let deleted = 0;

    for (const id of ids) {
      if (exceptId && id === exceptId) continue;
      await this.delete(id);
      deleted += 1;
    }

    return deleted;
  }

  /** Clean up expired sessions; call it from cron/queue when needed. */
  async prune(): Promise<number> {
    const result = await Database.execute("DELETE FROM sessions WHERE expires_at <= ?", [
      new Date(this.now()).toISOString(),
    ]);
    return result.changes;
  }
}
