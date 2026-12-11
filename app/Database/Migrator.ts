import { Database } from "./Database";
import type { DatabaseDriver, Row } from "./types";

export interface Migration {
  /** Nama unik, urut secara kronologis (contoh: 0001_create_users). */
  name: string;
  /** Satu atau beberapa statement untuk apply. */
  up: string | string[];
  /** Opsional, untuk rollback. */
  down?: string | string[];
}

const MIGRATIONS_TABLE = "migrations";

function toStatements(sql: string | string[] | undefined): string[] {
  if (!sql) return [];
  const list = Array.isArray(sql) ? sql : [sql];
  return list.map((statement) => statement.trim()).filter(Boolean);
}

/**
 * Migrator sederhana yang menyimpan state di tabel `migrations`.
 * Portable antara bun:sqlite dan D1 (tidak butuh filesystem).
 */
export class Migrator {
  constructor(private readonly db: DatabaseDriver) {}

  private async ensureTable(): Promise<void> {
    await this.db.exec(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL
      );`,
    );
  }

  async applied(): Promise<string[]> {
    await this.ensureTable();
    const rows = await this.db.query<{ name: string }>(
      `SELECT name FROM ${MIGRATIONS_TABLE} ORDER BY name ASC`,
    );
    return rows.map((row) => row.name);
  }

  async pending(migrations: Migration[]): Promise<Migration[]> {
    const applied = new Set(await this.applied());
    return migrations.filter((migration) => !applied.has(migration.name));
  }

  async status(migrations: Migration[]): Promise<{ applied: string[]; pending: string[] }> {
    const applied = await this.applied();
    const appliedSet = new Set(applied);
    return {
      applied,
      pending: migrations
        .filter((migration) => !appliedSet.has(migration.name))
        .map((migration) => migration.name),
    };
  }

  /** Jalankan semua migration yang belum pernah di-apply. */
  async migrate(migrations: Migration[]): Promise<string[]> {
    const pending = await this.pending(migrations);
    const done: string[] = [];

    for (const migration of pending) {
      for (const statement of toStatements(migration.up)) {
        await this.db.exec(statement);
      }

      try {
        await this.db.run(
          `INSERT INTO ${MIGRATIONS_TABLE} (name, applied_at) VALUES (?, ?)`,
          [migration.name, new Date().toISOString()],
        );
      } catch (error) {
        // Beberapa isolate Workers bisa migrate bersamaan; UNIQUE constraint aman diabaikan.
        if (!/unique|already exists/i.test(String(error))) throw error;
        continue;
      }

      done.push(migration.name);
    }

    return done;
  }

  /** Rollback `steps` migration terakhir (default 1). */
  async rollback(migrations: Migration[], steps = 1): Promise<string[]> {
    const applied = await this.applied();
    const byName = new Map(migrations.map((migration) => [migration.name, migration]));
    const targets = applied.slice(-steps).reverse();
    const rolledBack: string[] = [];

    for (const name of targets) {
      const migration = byName.get(name);
      if (!migration) {
        throw new Error(`Migration "${name}" tercatat tapi tidak ada di registry.`);
      }
      for (const statement of toStatements(migration.down).reverse()) {
        await this.db.exec(statement);
      }
      await this.db.run(`DELETE FROM ${MIGRATIONS_TABLE} WHERE name = ?`, [name]);
      rolledBack.push(name);
    }

    return rolledBack;
  }

  /** Rollback semua, lalu migrate ulang. */
  async fresh(migrations: Migration[]): Promise<string[]> {
    const applied = await this.applied();
    if (applied.length > 0) {
      await this.rollback(migrations, applied.length);
    }
    return this.migrate(migrations);
  }

  /** Cek cepat koneksi + state. */
  async health(): Promise<Row> {
    const applied = await this.applied();
    return { driver: this.db.name, applied: applied.length };
  }
}
