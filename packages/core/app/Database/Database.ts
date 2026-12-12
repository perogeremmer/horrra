import { Transaction, TransactionError } from "./Transaction";
import type { BatchStatement, DatabaseDriver, DriverResult, Row } from "./types";

let activeDriver: DatabaseDriver | undefined;
let activeTransaction: Transaction | undefined;

function driver(): DatabaseDriver {
  if (!activeDriver) {
    throw new Error(
      "Database is not configured. Call Database.use(driver) or build the app through createApp().",
    );
  }
  return activeDriver;
}

function assertOutsideTransaction(operation: string): void {
  if (!activeTransaction) return;

  throw new TransactionError(
    `${operation} cannot be used inside a transaction because results only exist after the batch runs. ` +
      "Use tx.execute(sql, params) to write, and read data before or after Database.transaction().",
  );
}

/**
 * Database facade, the equivalent of `DB::` in Laravel.
 *
 * Raw query example:
 *   await Database.raw<UserRow>("SELECT * FROM users WHERE role = ?", ["admin"]);
 *   await Database.execute("UPDATE users SET role = ? WHERE id = ?", ["admin", 1]);
 *
 * Portable transaction example (atomic on both SQLite and D1):
 *   await Database.transaction((tx) => {
 *     tx.execute("UPDATE accounts SET balance = balance - ? WHERE id = ?", [100, 1]);
 *     tx.execute("UPDATE accounts SET balance = balance + ? WHERE id = ?", [100, 2]);
 *   });
 */
export const Database = {
  use(next: DatabaseDriver): void {
    activeDriver = next;
    activeTransaction = undefined;
  },

  get driver(): DatabaseDriver {
    return driver();
  },

  async query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    assertOutsideTransaction("Database.query");
    return driver().query<T>(sql, params);
  },

  /** Explicit alias for raw SELECT queries. */
  async raw<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return Database.query<T>(sql, params);
  },

  async execute(sql: string, params: unknown[] = []): Promise<DriverResult> {
    assertOutsideTransaction("Database.execute");
    return driver().run(sql, params);
  },

  async first<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await Database.query<T>(sql, params);
    return rows[0] ?? null;
  },

  /**
   * Run several statements as one atomic batch.
   *
   * The callback only queues statements through `tx`; the result is a
   * `DriverResult[]` in the same order as the queue. Transactions cannot be
   * nested, and queries inside the callback are rejected on purpose.
   */
  async transaction(
    callback: (tx: Transaction) => void | Promise<void>,
  ): Promise<DriverResult[]> {
    if (activeTransaction) {
      throw new TransactionError("Transactions cannot be nested");
    }

    const tx = new Transaction();
    activeTransaction = tx;

    try {
      await callback(tx);
    } finally {
      activeTransaction = undefined;
    }

    const statements: readonly BatchStatement[] = tx.statements;
    if (statements.length === 0) return [];

    return driver().batch([...statements]);
  },

  close(): void {
    activeDriver?.close?.();
    activeDriver = undefined;
    activeTransaction = undefined;
  },
};

export { Transaction, TransactionError };
