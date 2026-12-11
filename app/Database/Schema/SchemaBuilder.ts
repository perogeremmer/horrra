import { Blueprint } from "./Blueprint";

export type BlueprintCallback = (table: Blueprint) => void;

/**
 * Kumpulan statement DDL yang dihasilkan oleh Schema builder.
 * Migrator yang mengeksekusinya, sehingga migrasi tetap berupa data
 * dan bisa diuji tanpa menyentuh database.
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

  /** Statement mentah (mis. data seed, backfill, atau DDL khusus SQLite). */
  raw(sql: string): this {
    const trimmed = sql.trim().replace(/;+$/, "");
    this.statements.push(`${trimmed};`);
    return this;
  }
}
