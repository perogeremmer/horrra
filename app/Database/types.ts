/** Satu baris hasil query (mirip array assoc di Laravel). */
export type Row = Record<string, unknown>;

/** Satu statement yang ikut dalam batch/transaksi. */
export interface BatchStatement {
  sql: string;
  params?: unknown[];
}

export interface DriverResult {
  /** ID baris yang baru di-insert (kalau ada). */
  lastInsertId: number | string | null;
  /** Jumlah baris yang terpengaruh. */
  changes: number;
}

/**
 * Kontrak driver database.
 *
 * Aplikasi (model/controller) hanya bergantung pada interface ini, sehingga:
 * - Bun dev/test  -> BunSqliteDriver (bun:sqlite)
 * - Cloudflare    -> D1Driver (SQLite milik Cloudflare)
 * - test cepat    -> bisa dibuat driver in-memory sendiri
 */
export interface DatabaseDriver {
  readonly name: string;
  /** SELECT -> array of rows. */
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** INSERT/UPDATE/DELETE -> metadata. */
  run(sql: string, params?: unknown[]): Promise<DriverResult>;
  /** Query multi-statement tanpa parameter (untuk migration/DDL). */
  exec(sql: string): Promise<void>;
  /**
   * Jalankan beberapa statement secara atomik.
   * D1 memakai `batch()`, SQLite memakai BEGIN/COMMIT.
   */
  batch(statements: BatchStatement[]): Promise<DriverResult[]>;
  close?(): void;
}

/**
 * Pecah SQL multi-statement menjadi per-statement (aman untuk string literal
 * dan komentar). Dibutuhkan karena `D1Database.exec()` memecah input dengan
 * cara yang tidak cocok untuk DDL multi-baris.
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
 * Samakan tipe parameter lintas driver:
 * SQLite tidak mengenal boolean/Date/undefined.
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
