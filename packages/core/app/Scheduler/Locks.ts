import { Database } from "@horrra/core/Database/Database";
import { randomToken } from "@horrra/core/Support/encoding";

export interface SchedulerLockStore {
  readonly name: string;
  acquire(lockName: string, owner: string, ttlSeconds: number): Promise<boolean>;
  release(lockName: string, owner: string): Promise<void>;
}

/**
 * Locks in the `scheduler_locks` table.
 *
 * Acquiring is one statement, so two isolates that fire the same cron at the
 * same time cannot both win: the loser gets no row back. An expired lock can
 * be taken over, which covers a worker that died mid task.
 */
export class DatabaseSchedulerLockStore implements SchedulerLockStore {
  readonly name = "database";

  constructor(private readonly now: () => number = Date.now) {}

  async acquire(lockName: string, owner: string, ttlSeconds: number): Promise<boolean> {
    const now = this.now();
    const nowIso = new Date(now).toISOString();
    const expiresIso = new Date(now + Math.max(1, Math.trunc(ttlSeconds)) * 1000).toISOString();

    const row = await Database.first<{ name: string }>(
      `INSERT INTO scheduler_locks (name, owner, locked_until) VALUES (?, ?, ?)
       ON CONFLICT(name) DO UPDATE SET
         owner = excluded.owner,
         locked_until = excluded.locked_until
       WHERE scheduler_locks.locked_until <= ?
       RETURNING name`,
      [lockName, owner, expiresIso, nowIso],
    );

    return row !== null;
  }

  async release(lockName: string, owner: string): Promise<void> {
    await Database.execute("DELETE FROM scheduler_locks WHERE name = ? AND owner = ?", [
      lockName,
      owner,
    ]);
  }

  /** Drop locks whose owner disappeared. */
  async prune(): Promise<number> {
    const result = await Database.execute("DELETE FROM scheduler_locks WHERE locked_until <= ?", [
      new Date(this.now()).toISOString(),
    ]);
    return result.changes;
  }
}

/** In-memory variant for tests that should not touch the database. */
export class MemorySchedulerLockStore implements SchedulerLockStore {
  readonly name = "memory";
  readonly #locks = new Map<string, { owner: string; until: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async acquire(lockName: string, owner: string, ttlSeconds: number): Promise<boolean> {
    const current = this.#locks.get(lockName);
    const now = this.now();

    if (current && current.until > now) return false;

    this.#locks.set(lockName, {
      owner,
      until: now + Math.max(1, Math.trunc(ttlSeconds)) * 1000,
    });
    return true;
  }

  async release(lockName: string, owner: string): Promise<void> {
    const current = this.#locks.get(lockName);
    if (current?.owner === owner) this.#locks.delete(lockName);
  }
}

export function newLockOwner(): string {
  return randomToken(9);
}
