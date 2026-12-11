import type { BatchStatement, DriverResult } from "./types";

/** Error khusus transaksi, supaya pesannya jelas dan mudah ditangkap. */
export class TransactionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransactionError";
  }
}

/**
 * Penampung statement yang akan dijalankan atomik oleh `driver.batch()`.
 *
 * Kenapa bukan `BEGIN`/`COMMIT` interaktif? Cloudflare D1 tidak mendukung
 * transaksi interaktif; satu-satunya jalan atomik di sana adalah `batch()`.
 * Karena itu transaksi portabel di Horrra berarti: kumpulkan statement dulu,
 * lalu eksekusi sebagai satu batch.
 */
export class Transaction {
  readonly #statements: BatchStatement[] = [];

  get statements(): readonly BatchStatement[] {
    return this.#statements;
  }

  get size(): number {
    return this.#statements.length;
  }

  /** Antrikan INSERT/UPDATE/DELETE/DDL. */
  execute(sql: string, params: unknown[] = []): void {
    if (!sql.trim()) throw new TransactionError("SQL kosong tidak bisa diantrikan");

    this.#statements.push({ sql, params });
    return;
  }

  /** Alias `execute`, mengikuti nama di `Database.execute`. */
  run(sql: string, params: unknown[] = []): void {
    this.execute(sql, params);
  }

  /**
   * Baca data di dalam transaksi sengaja tidak didukung: hasil query baru ada
   * setelah batch dijalankan, dan D1 tidak bisa menjalankan query interaktif.
   * Baca data sebelum atau sesudah `Database.transaction()`.
   */
  query(): never {
    throw new TransactionError(
      "query tidak tersedia di dalam transaksi. Baca data sebelum atau sesudah Database.transaction().",
    );
  }

  first(): never {
    return this.query();
  }
}

/** Hasil satu transaksi: satu `DriverResult` per statement, urut sesuai antrean. */
export type TransactionResults = DriverResult[];
