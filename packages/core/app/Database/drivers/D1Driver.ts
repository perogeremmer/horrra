import {
  normalizeParams,
  splitStatements,
  type BatchStatement,
  type DatabaseDriver,
  type DriverResult,
  type Row,
} from "../types";

/**
 * Minimal D1 (Cloudflare) types so this project does not have to
 * import @cloudflare/workers-types during typecheck.
 */
export interface D1ResultLike<T = unknown> {
  results?: T[];
  success?: boolean;
  meta?: {
    last_row_id?: number | string | null;
    changes?: number;
    rows_read?: number;
    rows_written?: number;
  };
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Row>(): Promise<D1ResultLike<T>>;
  run(): Promise<D1ResultLike<never>>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
  exec(sql: string): Promise<D1ResultLike<unknown>>;
  batch(statements: D1PreparedStatementLike[]): Promise<D1ResultLike<unknown>[]>;
}

/**
 * Cloudflare D1 driver (serverless SQLite).
 * D1 does not support interactive transactions; use `batch()` when you need atomicity.
 */
export class D1Driver implements DatabaseDriver {
  readonly name = "d1";
  private readonly db: D1DatabaseLike;

  constructor(db: D1DatabaseLike) {
    this.db = db;
  }

  async query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.db.prepare(sql).bind(...normalizeParams(params)).all<T>();
    return result.results ?? [];
  }

  async run(sql: string, params: unknown[] = []): Promise<DriverResult> {
    const result = await this.db.prepare(sql).bind(...normalizeParams(params)).run();
    return {
      lastInsertId: result.meta?.last_row_id ?? null,
      changes: result.meta?.changes ?? 0,
    };
  }

  /**
   * D1 transaction: `batch()` runs every statement in one implicit
   * transaction. A failure in any statement cancels the whole batch.
   */
  async batch(statements: BatchStatement[]): Promise<DriverResult[]> {
    if (statements.length === 0) return [];

    const prepared = statements.map((statement) =>
      this.db.prepare(statement.sql).bind(...normalizeParams(statement.params ?? [])),
    );
    const results = await this.db.batch(prepared);

    return results.map((result) => ({
      lastInsertId: result.meta?.last_row_id ?? null,
      changes: result.meta?.changes ?? 0,
    }));
  }

  async exec(sql: string): Promise<void> {
    // `D1Database.exec()` splits input in a way that does not work for
    // multi-line DDL, so we split it ourselves and run each statement.
    for (const statement of splitStatements(sql)) {
      await this.db.prepare(statement).run();
    }
  }
}

export function isD1Database(value: unknown): value is D1DatabaseLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as D1DatabaseLike).prepare === "function" &&
    typeof (value as D1DatabaseLike).exec === "function"
  );
}
