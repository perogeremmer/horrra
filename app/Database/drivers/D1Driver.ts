import {
  normalizeParams,
  splitStatements,
  type BatchStatement,
  type DatabaseDriver,
  type DriverResult,
  type Row,
} from "../types";

/**
 * Tipe minimal D1 (Cloudflare) supaya project ini tidak wajib
 * meng-import @cloudflare/workers-types saat typecheck.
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
 * Driver Cloudflare D1 (SQLite serverless).
 * D1 tidak mendukung transaksi interaktif; gunakan `batch()` bila butuh atomik.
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
   * Transaksi D1: `batch()` menjalankan semua statement dalam satu transaksi
   * implisit. Gagal di statement mana pun berarti seluruh batch dibatalkan.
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
    // `D1Database.exec()` memecah input dengan cara yang tidak cocok untuk
    // DDL multi-baris, jadi kita pecah sendiri lalu jalankan per statement.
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
