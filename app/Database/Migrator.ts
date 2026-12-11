import { SchemaBuilder } from "./Schema/SchemaBuilder";
import type { DatabaseDriver, Row } from "./types";

/** Migrasi bisa berupa SQL mentah atau memakai Schema builder. */
export type MigrationBody = string | string[] | ((schema: SchemaBuilder) => void);

export interface Migration {
  /** Nama unik, urut secara kronologis (contoh: 0001_create_users). */
  name: string;
  /** Satu atau beberapa statement, atau callback Schema builder. */
  up: MigrationBody;
  /** Opsional, untuk rollback. */
  down?: MigrationBody;
}

export interface MigrationRecord {
  name: string;
  batch: number;
}

export interface MigrationStatus {
  applied: string[];
  pending: string[];
  batch: number;
  batches: { batch: number; migrations: string[] }[];
}

export interface RollbackOptions {
  /** Rollback N migrasi terakhir. Default: seluruh batch terakhir. */
  step?: number;
}

const MIGRATIONS_TABLE = "migrations";

function toStatements(body: MigrationBody | undefined): string[] {
  if (!body) return [];

  if (typeof body === "function") {
    const schema = new SchemaBuilder();
    body(schema);
    return schema.statements;
  }

  const list = Array.isArray(body) ? body : [body];
  return list.map((statement) => statement.trim()).filter(Boolean);
}

/**
 * Migrator sederhana dengan semantik mirip Laravel:
 * - tabel `migrations` menyimpan `name`, `batch`, `applied_at`
 * - `rollback()` default mengembalikan seluruh batch terakhir
 * - `rollback({ step: n })` mengembalikan N migrasi terakhir
 * - `reset()` rollback semua, `refresh()` reset + migrate
 *
 * Portable antara bun:sqlite dan D1 (tanpa filesystem).
 */
export class Migrator {
  private prepared = false;

  constructor(private readonly db: DatabaseDriver) {}

  private async ensureTable(): Promise<void> {
    await this.db.exec(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        batch INTEGER NOT NULL DEFAULT 1,
        applied_at TEXT NOT NULL
      );`,
    );

    if (this.prepared) return;

    // Database lama (sebelum ada batch) perlu di-upgrade.
    try {
      const columns = await this.db.query<{ name: string }>(
        `PRAGMA table_info(${MIGRATIONS_TABLE})`,
      );
      if (!columns.some((column) => column.name === "batch")) {
        await this.db.exec(
          `ALTER TABLE ${MIGRATIONS_TABLE} ADD COLUMN batch INTEGER NOT NULL DEFAULT 1;`,
        );
      }
    } catch {
      // Sebagian driver membatasi PRAGMA; coba ALTER dan abaikan error
      // "duplicate column" bila kolom sudah ada.
      try {
        await this.db.exec(
          `ALTER TABLE ${MIGRATIONS_TABLE} ADD COLUMN batch INTEGER NOT NULL DEFAULT 1;`,
        );
      } catch {
        // diabaikan
      }
    }

    this.prepared = true;
  }

  private async records(): Promise<MigrationRecord[]> {
    await this.ensureTable();
    return this.db.query<MigrationRecord>(
      `SELECT name, batch FROM ${MIGRATIONS_TABLE} ORDER BY id ASC`,
    );
  }

  async applied(): Promise<string[]> {
    return (await this.records()).map((record) => record.name);
  }

  async lastBatch(): Promise<number> {
    const records = await this.records();
    return records.length > 0 ? (records[records.length - 1]?.batch ?? 0) : 0;
  }

  async pending(migrations: Migration[]): Promise<Migration[]> {
    const applied = new Set(await this.applied());
    return migrations.filter((migration) => !applied.has(migration.name));
  }

  async status(migrations: Migration[]): Promise<MigrationStatus> {
    const records = await this.records();
    const applied = records.map((record) => record.name);
    const appliedSet = new Set(applied);

    const grouped = new Map<number, string[]>();
    for (const record of records) {
      const names = grouped.get(record.batch) ?? [];
      names.push(record.name);
      grouped.set(record.batch, names);
    }

    return {
      applied,
      pending: migrations
        .filter((migration) => !appliedSet.has(migration.name))
        .map((migration) => migration.name),
      batch: records.length > 0 ? (records[records.length - 1]?.batch ?? 0) : 0,
      batches: [...grouped.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([batch, names]) => ({ batch, migrations: names })),
    };
  }

  /** Jalankan semua migrasi yang belum pernah di-apply, dalam satu batch baru. */
  async migrate(migrations: Migration[]): Promise<string[]> {
    const pending = await this.pending(migrations);
    if (pending.length === 0) return [];

    const batch = (await this.lastBatch()) + 1;
    const done: string[] = [];

    for (const migration of pending) {
      for (const statement of toStatements(migration.up)) {
        await this.db.exec(statement);
      }

      try {
        await this.db.run(
          `INSERT INTO ${MIGRATIONS_TABLE} (name, batch, applied_at) VALUES (?, ?, ?)`,
          [migration.name, batch, new Date().toISOString()],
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

  /**
   * Rollback batch terakhir (default) atau N migrasi terakhir lewat `step`.
   * Migrasi dijalankan berurutan terbalik, masing-masing `down`-nya juga dibalik.
   */
  async rollback(
    migrations: Migration[],
    options: RollbackOptions | number = {},
  ): Promise<string[]> {
    const opts = typeof options === "number" ? { step: options } : options;
    const records = await this.records();
    if (records.length === 0) return [];

    const lastBatch = records[records.length - 1]?.batch ?? 0;
    const targets =
      opts.step && opts.step > 0
        ? records.slice(-opts.step)
        : records.filter((record) => record.batch === lastBatch);

    const byName = new Map(migrations.map((migration) => [migration.name, migration]));
    const rolledBack: string[] = [];

    for (const record of [...targets].reverse()) {
      const migration = byName.get(record.name);
      if (!migration) {
        throw new Error(
          `Migration "${record.name}" is recorded but missing from the registry. ` +
            "Did you delete the migration file?",
        );
      }

      for (const statement of toStatements(migration.down).reverse()) {
        await this.db.exec(statement);
      }
      await this.db.run(`DELETE FROM ${MIGRATIONS_TABLE} WHERE name = ?`, [record.name]);
      rolledBack.push(record.name);
    }

    return rolledBack;
  }

  /** Rollback semua migrasi (kebalikan dari `migrate`). */
  async reset(migrations: Migration[]): Promise<string[]> {
    const records = await this.records();
    if (records.length === 0) return [];
    return this.rollback(migrations, { step: records.length });
  }

  /** Rollback semua lalu migrate ulang. */
  async refresh(migrations: Migration[]): Promise<string[]> {
    await this.reset(migrations);
    return this.migrate(migrations);
  }

  /** Alias `refresh` (kompatibilitas dengan versi awal Horrra). */
  async fresh(migrations: Migration[]): Promise<string[]> {
    return this.refresh(migrations);
  }

  /** Cek cepat koneksi + state. */
  async health(): Promise<Row> {
    const applied = await this.applied();
    return { driver: this.db.name, applied: applied.length };
  }
}
