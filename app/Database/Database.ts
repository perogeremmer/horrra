import type { DatabaseDriver, DriverResult, Row } from "./types";

let activeDriver: DatabaseDriver | undefined;

function driver(): DatabaseDriver {
  if (!activeDriver) {
    throw new Error(
      "Database belum dikonfigurasi. Panggil Database.use(driver) atau buat app lewat createApp().",
    );
  }
  return activeDriver;
}

/**
 * Facade database — analog `DB::` di Laravel.
 *
 * Contoh raw query:
 *   await Database.raw<UserRow>("SELECT * FROM users WHERE role = ?", ["admin"]);
 *   await Database.execute("UPDATE users SET role = ? WHERE id = ?", ["admin", 1]);
 */
export const Database = {
  use(next: DatabaseDriver): void {
    activeDriver = next;
  },

  get driver(): DatabaseDriver {
    return driver();
  },

  async query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return driver().query<T>(sql, params);
  },

  /** Alias eksplisit untuk query SELECT mentah. */
  async raw<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return driver().query<T>(sql, params);
  },

  async execute(sql: string, params: unknown[] = []): Promise<DriverResult> {
    return driver().run(sql, params);
  },

  async first<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await driver().query<T>(sql, params);
    return rows[0] ?? null;
  },

  close(): void {
    activeDriver?.close?.();
    activeDriver = undefined;
  },
};
