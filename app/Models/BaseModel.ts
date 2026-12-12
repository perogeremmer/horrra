import { Database } from "@horrra/core/Database/Database";
import type { Row } from "@horrra/core/Database/types";
import { assertIdentifier, BelongsTo, HasMany, type RelationOptions } from "./relations";

export { assertIdentifier } from "./relations";

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
}

/**
 * ActiveRecord/Laravel Eloquent style base model (lightweight version).
 *
 * The row type comes from `database/schema.ts`, so the compiler checks the
 * columns used by a model:
 *
 *   class UserModel extends BaseModel<UserRow> {}
 *
 *   await User.find(1);              // UserRow | null
 *   await User.where("emial", "x");  // compile error: not a column
 *
 * Need a complex query? Use `User.raw<T>(...)` or `Database.raw<T>(...)`.
 */
export abstract class BaseModel<TRow extends object = Row> {
  abstract readonly table: string;
  /** Columns that may be mass assigned (similar to `$fillable`). */
  readonly fillable: readonly (keyof TRow & string)[] = [];
  readonly timestamps = true;
  readonly primaryKey = "id";

  protected tableName(): string {
    return assertIdentifier(this.table);
  }

  protected primaryKeyName(): string {
    return assertIdentifier(this.primaryKey);
  }

  /**
   * One-to-many relation without a manual join.
   *
   *   posts(userId) { return this.hasMany<PostRow>("posts", "user_id", userId); }
   *   await User.posts(user.id).get();
   */
  protected hasMany<T extends object = Row>(
    table: string,
    foreignKey: string,
    value: number | string,
    options: RelationOptions = {},
  ): HasMany<T> {
    return new HasMany<T>(table, foreignKey, value, options);
  }

  /** Many-to-one relation. */
  protected belongsTo<T extends object = Row>(
    table: string,
    ownerKey: string,
    value: number | string,
  ): BelongsTo<T> {
    return new BelongsTo<T>(table, ownerKey, value);
  }

  protected fill(data: Record<string, unknown>, isUpdate = false): Record<string, unknown> {
    const values: Record<string, unknown> = {};

    for (const column of this.fillable) {
      if (data[column] !== undefined) values[column] = data[column];
    }

    if (this.timestamps) {
      const now = new Date().toISOString();
      if (!isUpdate) values.created_at = now;
      values.updated_at = now;
    }

    return values;
  }

  async all(): Promise<TRow[]> {
    return Database.raw<TRow>(
      `SELECT * FROM ${this.tableName()} ORDER BY ${this.primaryKeyName()} ASC`,
    );
  }

  async find(id: number | string): Promise<TRow | null> {
    return Database.first<TRow>(
      `SELECT * FROM ${this.tableName()} WHERE ${this.primaryKeyName()} = ? LIMIT 1`,
      [id],
    );
  }

  async where<K extends keyof TRow & string>(column: K, value: TRow[K]): Promise<TRow[]> {
    return Database.raw<TRow>(
      `SELECT * FROM ${this.tableName()} WHERE ${assertIdentifier(column)} = ?`,
      [value],
    );
  }

  async first<K extends keyof TRow & string>(column: K, value: TRow[K]): Promise<TRow | null> {
    return Database.first<TRow>(
      `SELECT * FROM ${this.tableName()} WHERE ${assertIdentifier(column)} = ? LIMIT 1`,
      [value],
    );
  }

  async create(data: Record<string, unknown>): Promise<TRow> {
    const values = this.fill(data);
    const columns = Object.keys(values);
    if (columns.length === 0) {
      throw new Error(`No fillable columns could be set on model ${this.table}.`);
    }

    const placeholders = columns.map(() => "?").join(", ");
    const result = await Database.execute(
      `INSERT INTO ${this.tableName()} (${columns
        .map((column) => assertIdentifier(column))
        .join(", ")}) VALUES (${placeholders})`,
      columns.map((column) => values[column]),
    );

    if (result.lastInsertId === null) {
      return values as TRow;
    }
    const row = await this.find(result.lastInsertId);
    return row ?? (values as TRow);
  }

  async update(id: number | string, data: Record<string, unknown>): Promise<TRow | null> {
    const values = this.fill(data, true);
    const columns = Object.keys(values);
    if (columns.length === 0) return this.find(id);

    await Database.execute(
      `UPDATE ${this.tableName()} SET ${columns
        .map((column) => `${assertIdentifier(column)} = ?`)
        .join(", ")} WHERE ${this.primaryKeyName()} = ?`,
      [...columns.map((column) => values[column]), id],
    );

    return this.find(id);
  }

  async delete(id: number | string): Promise<number> {
    const result = await Database.execute(
      `DELETE FROM ${this.tableName()} WHERE ${this.primaryKeyName()} = ?`,
      [id],
    );
    return result.changes;
  }

  async count(): Promise<number> {
    const row = await Database.first<{ total: number | string }>(
      `SELECT COUNT(*) AS total FROM ${this.tableName()}`,
    );
    return Number(row?.total ?? 0);
  }

  async paginate(page = 1, perPage = 15): Promise<Paginated<TRow>> {
    const currentPage = Math.max(1, Math.trunc(page));
    const size = Math.min(100, Math.max(1, Math.trunc(perPage)));
    const offset = (currentPage - 1) * size;

    const data = await Database.raw<TRow>(
      `SELECT * FROM ${this.tableName()} ORDER BY ${this.primaryKeyName()} ASC LIMIT ? OFFSET ?`,
      [size, offset],
    );
    const total = await this.count();

    return {
      data,
      total,
      page: currentPage,
      perPage: size,
      lastPage: Math.max(1, Math.ceil(total / size)),
    };
  }

  /** Escape hatch: raw SQL through the model. */
  async raw<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return Database.raw<T>(sql, params);
  }
}
