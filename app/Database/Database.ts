import { Transaction, TransactionError } from "./Transaction";
import type { BatchStatement, DatabaseDriver, DriverResult, Row } from "./types";

let activeDriver: DatabaseDriver | undefined;
let activeTransaction: Transaction | undefined;

function driver(): DatabaseDriver {
  if (!activeDriver) {
    throw new Error(
      "Database belum dikonfigurasi. Panggil Database.use(driver) atau buat app lewat createApp().",
    );
  }
  return activeDriver;
}

function assertOutsideTransaction(operation: string): void {
  if (!activeTransaction) return;

  throw new TransactionError(
    `${operation} tidak boleh dipakai di dalam transaksi karena hasilnya baru ada setelah batch dijalankan. ` +
      "Pakai tx.execute(sql, params) untuk menulis, dan baca data sebelum atau sesudah Database.transaction().",
  );
}

/**
 * Facade database, analog `DB::` di Laravel.
 *
 * Contoh raw query:
 *   await Database.raw<UserRow>("SELECT * FROM users WHERE role = ?", ["admin"]);
 *   await Database.execute("UPDATE users SET role = ? WHERE id = ?", ["admin", 1]);
 *
 * Contoh transaksi portable (atomik di SQLite dan D1):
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

  /** Alias eksplisit untuk query SELECT mentah. */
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
   * Jalankan beberapa statement sebagai satu batch atomik.
   *
   * Callback hanya mengantrekan statement lewat `tx`; hasilnya berupa
   * `DriverResult[]` dengan urutan sama seperti antrean. Transaksi tidak bisa
   * bersarang, dan query di dalam callback sengaja ditolak.
   */
  async transaction(
    callback: (tx: Transaction) => void | Promise<void>,
  ): Promise<DriverResult[]> {
    if (activeTransaction) {
      throw new TransactionError("Transaksi tidak bisa bersarang (nested transaction)");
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
