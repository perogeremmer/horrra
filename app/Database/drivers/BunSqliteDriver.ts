import { Database as SqliteDatabase } from "bun:sqlite";
import {
  normalizeParams,
  type BatchStatement,
  type DatabaseDriver,
  type DriverResult,
  type Row,
} from "../types";

/**
 * Driver SQLite lokal berbasis `bun:sqlite`.
 * Dipakai untuk development (`bun run dev`), CLI migration, dan unit test.
 */
export class BunSqliteDriver implements DatabaseDriver {
  readonly name = "bun-sqlite";
  private readonly sqlite: SqliteDatabase;

  constructor(path = ":memory:") {
    this.sqlite = new SqliteDatabase(path, { create: true });
    this.sqlite.exec("PRAGMA foreign_keys = ON;");
    if (path !== ":memory:") {
      this.sqlite.exec("PRAGMA journal_mode = WAL;");
    }
  }

  async query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const statement = this.sqlite.query(sql);
    return statement.all(...(normalizeParams(params) as never[])) as T[];
  }

  async run(sql: string, params: unknown[] = []): Promise<DriverResult> {
    const result = this.sqlite.query(sql).run(...(normalizeParams(params) as never[]));
    const lastInsertId =
      typeof result.lastInsertRowid === "bigint"
        ? Number(result.lastInsertRowid)
        : result.lastInsertRowid;
    return { lastInsertId: lastInsertId ?? null, changes: result.changes };
  }

  async exec(sql: string): Promise<void> {
    this.sqlite.exec(sql);
  }

  /**
   * Transaksi sungguhan untuk Bun: BEGIN, jalankan semua statement, COMMIT.
   * Satu statement gagal berarti ROLLBACK, jadi tidak ada yang tersimpan.
   */
  async batch(statements: BatchStatement[]): Promise<DriverResult[]> {
    if (statements.length === 0) return [];

    const results: DriverResult[] = [];
    this.sqlite.exec("BEGIN");

    try {
      for (const statement of statements) {
        results.push(await this.run(statement.sql, statement.params ?? []));
      }
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    this.sqlite.close();
  }
}
