import { Database as SqliteDatabase } from "bun:sqlite";
import {
  normalizeParams,
  type BatchStatement,
  type DatabaseDriver,
  type DriverResult,
  type Row,
} from "../types";

/**
 * Local SQLite driver based on `bun:sqlite`.
 * Used for development (`bun run dev`), the migration CLI, and unit tests.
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
   * Real transaction for Bun: BEGIN, run every statement, COMMIT.
   * One failing statement means ROLLBACK, so nothing is persisted.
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
