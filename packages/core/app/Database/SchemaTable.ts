/**
 * Declarative table shapes.
 *
 * The application's `database/schema.ts` declares its tables with
 * `defineTable`, and `bun run schema:check` verifies them against the live
 * database. The helper lives here because it is part of the framework contract,
 * not application code.
 */
export interface TableSchema {
  readonly name: string;
  readonly columns: readonly string[];
}

export function defineTable<TRow extends object>(
  name: string,
  columns: readonly (keyof TRow & string)[],
): TableSchema {
  return { name, columns };
}
