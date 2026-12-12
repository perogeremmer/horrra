import { Database } from "@horrra/core/Database/Database";
import type { Row } from "@horrra/core/Database/types";

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Validate table/column names so a relation cannot be injected with SQL. */
export function assertIdentifier(value: string): string {
  if (!IDENTIFIER.test(value)) {
    throw new Error(`Invalid identifier: "${value}"`);
  }
  return value;
}

/** Resolve the key value from a model row or from a plain id. */
export function keyOf<T extends object>(value: T | number | string, key = "id"): number | string {
  if (typeof value === "number" || typeof value === "string") return value;

  const resolved = (value as Record<string, unknown>)[key];
  if (resolved === undefined || resolved === null) {
    throw new Error(`Column "${key}" is missing from the model row`);
  }

  return resolved as number | string;
}

export interface RelationOptions {
  orderBy?: string;
  direction?: "ASC" | "DESC";
}

/**
 * One-to-many relation (`hasMany`), for example `User.posts(userId)`.
 *
 * Because models in Horrra are single instances (not rows like Eloquent),
 * the key value is passed explicitly: `User.posts(user.id)`.
 */
export class HasMany<T extends object = Row> {
  readonly #table: string;
  readonly #foreignKey: string;
  readonly #value: number | string;
  readonly #order: string;

  constructor(
    table: string,
    foreignKey: string,
    value: number | string,
    options: RelationOptions = {},
  ) {
    this.#table = assertIdentifier(table);
    this.#foreignKey = assertIdentifier(foreignKey);
    this.#value = value;

    const column = assertIdentifier(options.orderBy ?? "id");
    const direction = options.direction === "DESC" ? "DESC" : "ASC";
    this.#order = `ORDER BY ${column} ${direction}`;
  }

  async get(): Promise<T[]> {
    return Database.raw<T>(
      `SELECT * FROM ${this.#table} WHERE ${this.#foreignKey} = ? ${this.#order}`,
      [this.#value],
    );
  }

  async first(): Promise<T | null> {
    const rows = await Database.raw<T>(
      `SELECT * FROM ${this.#table} WHERE ${this.#foreignKey} = ? ${this.#order} LIMIT 1`,
      [this.#value],
    );
    return rows[0] ?? null;
  }

  async count(): Promise<number> {
    const row = await Database.first<{ total: number | string }>(
      `SELECT COUNT(*) AS total FROM ${this.#table} WHERE ${this.#foreignKey} = ?`,
      [this.#value],
    );
    return Number(row?.total ?? 0);
  }

  async exists(): Promise<boolean> {
    return (await this.count()) > 0;
  }
}

/** Many-to-one relation (`belongsTo`), for example `Post.author(userId)`. */
export class BelongsTo<T extends object = Row> {
  readonly #table: string;
  readonly #ownerKey: string;
  readonly #value: number | string;

  constructor(table: string, ownerKey: string, value: number | string) {
    this.#table = assertIdentifier(table);
    this.#ownerKey = assertIdentifier(ownerKey);
    this.#value = value;
  }

  async get(): Promise<T | null> {
    return Database.first<T>(
      `SELECT * FROM ${this.#table} WHERE ${this.#ownerKey} = ? LIMIT 1`,
      [this.#value],
    );
  }

  async exists(): Promise<boolean> {
    return (await this.get()) !== null;
  }
}
