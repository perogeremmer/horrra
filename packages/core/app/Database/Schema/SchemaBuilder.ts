import { Blueprint } from "./Blueprint";

export type BlueprintCallback = (table: Blueprint) => void;

/**
 * The DDL statements produced by the Schema builder.
 * The Migrator executes them, so a migration stays plain data
 * and can be tested without touching the database.
 */
export class SchemaBuilder {
  readonly statements: string[] = [];

  create(table: string, callback: BlueprintCallback): this {
    const blueprint = new Blueprint(table, "create");
    callback(blueprint);
    this.statements.push(...blueprint.toStatements());
    return this;
  }

  table(table: string, callback: BlueprintCallback): this {
    const blueprint = new Blueprint(table, "alter");
    callback(blueprint);
    this.statements.push(...blueprint.toStatements());
    return this;
  }

  drop(table: string): this {
    this.statements.push(`DROP TABLE IF EXISTS "${table}";`);
    return this;
  }

  dropIfExists(table: string): this {
    return this.drop(table);
  }

  rename(from: string, to: string): this {
    this.statements.push(`ALTER TABLE "${from}" RENAME TO "${to}";`);
    return this;
  }

  /** Raw statement (e.g. seed data, backfill, or SQLite-specific DDL). */
  raw(sql: string): this {
    const trimmed = sql.trim().replace(/;+$/, "");
    this.statements.push(`${trimmed};`);
    return this;
  }
}
