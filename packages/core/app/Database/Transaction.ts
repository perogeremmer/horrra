import type { BatchStatement, DriverResult } from "./types";

/** Transaction-specific error, so the message is clear and easy to catch. */
export class TransactionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransactionError";
  }
}

/**
 * Queue of statements that `driver.batch()` runs atomically.
 *
 * Why not interactive `BEGIN`/`COMMIT`? Cloudflare D1 does not support
 * interactive transactions; the only atomic path there is `batch()`.
 * So a portable transaction in Horrra means: collect statements first,
 * then execute them as a single batch.
 */
export class Transaction {
  readonly #statements: BatchStatement[] = [];

  get statements(): readonly BatchStatement[] {
    return this.#statements;
  }

  get size(): number {
    return this.#statements.length;
  }

  /** Queue an INSERT/UPDATE/DELETE/DDL statement. */
  execute(sql: string, params: unknown[] = []): void {
    if (!sql.trim()) throw new TransactionError("Empty SQL cannot be queued");

    this.#statements.push({ sql, params });
    return;
  }

  /** Alias of `execute`, matching the name used by `Database.execute`. */
  run(sql: string, params: unknown[] = []): void {
    this.execute(sql, params);
  }

  /**
   * Reading data inside a transaction is deliberately unsupported: query
   * results only exist after the batch runs, and D1 cannot run interactive
   * queries. Read data before or after `Database.transaction()`.
   */
  query(): never {
    throw new TransactionError(
      "query is not available inside a transaction. Read data before or after Database.transaction().",
    );
  }

  first(): never {
    return this.query();
  }
}

/** Result of one transaction: one `DriverResult` per statement, in queue order. */
export type TransactionResults = DriverResult[];
