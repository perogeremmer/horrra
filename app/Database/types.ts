/** One row of a query result (like an associative array in Laravel). */
export type Row = Record<string, unknown>;

/** One statement that takes part in a batch/transaction. */
export interface BatchStatement {
  sql: string;
  params?: unknown[];
}

export interface DriverResult {
  /** ID of the newly inserted row (when available). */
  lastInsertId: number | string | null;
  /** Number of affected rows. */
  changes: number;
}

/**
 * Database driver contract.
 *
 * The application (models/controllers) depends only on this interface, so:
 * - Bun dev/test   -> BunSqliteDriver (bun:sqlite)
 * - Cloudflare     -> D1Driver (Cloudflare's SQLite)
 * - fast tests     -> you can write your own in-memory driver
 */
export interface DatabaseDriver {
  readonly name: string;
  /** SELECT -> array of rows. */
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** INSERT/UPDATE/DELETE -> metadata. */
  run(sql: string, params?: unknown[]): Promise<DriverResult>;
  /** Multi-statement query without parameters (for migrations/DDL). */
  exec(sql: string): Promise<void>;
  /**
   * Run several statements atomically.
   * D1 uses `batch()`, SQLite uses BEGIN/COMMIT.
   */
  batch(statements: BatchStatement[]): Promise<DriverResult[]>;
  close?(): void;
}

/**
 * Split a multi-statement SQL string into single statements (safe for string
 * literals and comments). Needed because `D1Database.exec()` splits input in a
 * way that does not work for multi-line DDL.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let quote: "'" | '"' | "`" | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!;
    const next = sql[index + 1];

    if (inLineComment) {
      if (char === "\n") inLineComment = false;
      current += char;
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        current += "*/";
        index += 1;
      } else {
        current += char;
      }
      continue;
    }

    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }

    if (char === "-" && next === "-") {
      inLineComment = true;
      current += char;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      current += char;
      continue;
    }

    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      current += char;
      continue;
    }

    if (char === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(`${trimmed};`);
      current = "";
      continue;
    }

    current += char;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

/**
 * Normalize parameter types across drivers:
 * SQLite does not understand boolean/Date/undefined.
 */
export function normalizeParams(params: unknown[] = []): unknown[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    if (value instanceof Date) return value.toISOString();
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      return JSON.stringify(value);
    }
    return value;
  });
}
