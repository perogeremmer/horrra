const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type ForeignAction = "cascade" | "set null" | "restrict" | "no action";

const FOREIGN_ACTIONS: ForeignAction[] = ["cascade", "set null", "restrict", "no action"];

function assertIdentifier(value: string): string {
  if (!IDENTIFIER.test(value)) {
    throw new Error(`Invalid SQL identifier: "${value}"`);
  }
  return value;
}

function quote(value: string): string {
  return `"${assertIdentifier(value)}"`;
}

function literal(value: unknown): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function toColumnList(columns: string | string[]): string[] {
  const list = Array.isArray(columns) ? columns : [columns];
  if (list.length === 0) {
    throw new Error("A key or index needs at least one column");
  }
  return list.map(assertIdentifier);
}

export interface ForeignKeyConfig {
  table: string;
  column: string;
  onDelete?: ForeignAction;
  onUpdate?: ForeignAction;
}

/**
 * Definition of a single column. Its method chaining mimics `$table->string(...)`
 * in Laravel (Blueprint), but produces SQLite/D1 SQL.
 */
export class Column {
  isNullable = false;
  defaultValueSet = false;
  defaultValue: unknown = null;
  uniqueFlag = false;
  indexFlag = false;
  primaryFlag = false;
  autoIncrement = false;
  foreignKey: ForeignKeyConfig | undefined;

  constructor(
    readonly name: string,
    readonly typeSql: string,
  ) {
    assertIdentifier(name);
  }

  nullable(): this {
    this.isNullable = true;
    return this;
  }

  notNull(): this {
    this.isNullable = false;
    return this;
  }

  default(value: unknown): this {
    this.defaultValueSet = true;
    this.defaultValue = value;
    return this;
  }

  unique(): this {
    this.uniqueFlag = true;
    return this;
  }

  index(): this {
    this.indexFlag = true;
    return this;
  }

  primary(): this {
    this.primaryFlag = true;
    return this;
  }

  references(table: string, column = "id"): this {
    assertIdentifier(table);
    assertIdentifier(column);
    this.foreignKey = { table, column };
    return this;
  }

  onDelete(action: ForeignAction): this {
    return this.setForeignAction("onDelete", action);
  }

  onUpdate(action: ForeignAction): this {
    return this.setForeignAction("onUpdate", action);
  }

  /** No-op in SQLite; provided so migrations from Laravel are easy to port. */
  unsigned(): this {
    return this;
  }

  private setForeignAction(key: "onDelete" | "onUpdate", action: ForeignAction): this {
    if (!this.foreignKey) {
      throw new Error(
        `Column "${this.name}": call .references(table) before .${key}(action)`,
      );
    }
    if (!FOREIGN_ACTIONS.includes(action)) {
      throw new Error(`Invalid foreign key action: "${action}"`);
    }
    this.foreignKey[key] = action;
    return this;
  }

  definition(): string {
    if (this.autoIncrement) {
      return `${quote(this.name)} INTEGER PRIMARY KEY AUTOINCREMENT`;
    }

    const parts = [quote(this.name), this.typeSql];
    if (this.primaryFlag) parts.push("PRIMARY KEY");
    if (!this.isNullable) parts.push("NOT NULL");
    if (this.defaultValueSet) parts.push(`DEFAULT ${literal(this.defaultValue)}`);
    return parts.join(" ");
  }
}

/**
 * Columns, keys, indexes, and foreign keys for one table.
 * Usually used through the `schema.create("users", (table) => { ... })` callback.
 */
export class Blueprint {
  private readonly columns: Column[] = [];
  private readonly indexes: { columns: string[]; unique: boolean }[] = [];
  private readonly primaryKey: string[] = [];
  private readonly dropColumns: string[] = [];

  constructor(
    readonly table: string,
    readonly mode: "create" | "alter",
  ) {
    assertIdentifier(table);
  }

  private column(name: string, typeSql: string): Column {
    const column = new Column(name, typeSql);
    this.columns.push(column);
    return column;
  }

  id(name = "id"): Column {
    const column = this.column(name, "INTEGER");
    column.autoIncrement = true;
    return column;
  }

  foreignId(name: string): Column {
    return this.column(name, "INTEGER");
  }

  string(name: string, length = 255): Column {
    if (!Number.isInteger(length) || length <= 0) {
      throw new Error(`Invalid length for column "${name}": ${length}`);
    }
    return this.column(name, `VARCHAR(${length})`);
  }

  text(name: string): Column {
    return this.column(name, "TEXT");
  }

  integer(name: string): Column {
    return this.column(name, "INTEGER");
  }

  bigInteger(name: string): Column {
    return this.column(name, "INTEGER");
  }

  boolean(name: string): Column {
    return this.column(name, "INTEGER");
  }

  float(name: string): Column {
    return this.column(name, "REAL");
  }

  decimal(name: string): Column {
    return this.column(name, "NUMERIC");
  }

  date(name: string): Column {
    return this.column(name, "TEXT");
  }

  datetime(name: string): Column {
    return this.column(name, "TEXT");
  }

  timestamp(name: string): Column {
    return this.column(name, "TEXT");
  }

  json(name: string): Column {
    return this.column(name, "TEXT");
  }

  uuid(name: string): Column {
    return this.column(name, "TEXT");
  }

  blob(name: string): Column {
    return this.column(name, "BLOB");
  }

  /** created_at + updated_at (nullable, disimpan sebagai ISO string). */
  timestamps(): this {
    this.datetime("created_at").nullable();
    this.datetime("updated_at").nullable();
    return this;
  }

  unique(columns: string | string[]): this {
    this.indexes.push({ columns: toColumnList(columns), unique: true });
    return this;
  }

  index(columns: string | string[]): this {
    this.indexes.push({ columns: toColumnList(columns), unique: false });
    return this;
  }

  primary(columns: string | string[]): this {
    this.primaryKey.push(...toColumnList(columns));
    return this;
  }

  /** `ALTER TABLE ... DROP COLUMN` (SQLite 3.35+ / D1). */
  dropColumn(name: string): this {
    this.dropColumns.push(assertIdentifier(name));
    return this;
  }

  toStatements(): string[] {
    return this.mode === "create" ? this.createStatements() : this.alterStatements();
  }

  private createStatements(): string[] {
    const lines = this.columns.map((column) => `  ${column.definition()}`);

    if (this.primaryKey.length > 0) {
      lines.push(`  PRIMARY KEY (${this.primaryKey.map(quote).join(", ")})`);
    }

    for (const column of this.columns) {
      const fk = column.foreignKey;
      if (!fk) continue;
      const actions = [
        fk.onDelete ? `ON DELETE ${fk.onDelete.toUpperCase()}` : "",
        fk.onUpdate ? `ON UPDATE ${fk.onUpdate.toUpperCase()}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      lines.push(
        `  FOREIGN KEY (${quote(column.name)}) REFERENCES ${quote(fk.table)} (${quote(fk.column)})${actions ? ` ${actions}` : ""}`,
      );
    }

    const statements = [
      `CREATE TABLE IF NOT EXISTS ${quote(this.table)} (\n${lines.join(",\n")}\n);`,
    ];
    statements.push(...this.indexStatements());
    return statements;
  }

  private alterStatements(): string[] {
    if (this.primaryKey.length > 0) {
      throw new Error(
        `Cannot add a primary key to the existing table "${this.table}" in SQLite/D1`,
      );
    }

    for (const column of this.columns) {
      if (column.autoIncrement) {
        throw new Error(
          `Cannot add auto-increment column "${column.name}" to the existing table "${this.table}"`,
        );
      }
      if (column.foreignKey) {
        throw new Error(
          `SQLite/D1 cannot add foreign key "${column.name}" via ALTER TABLE. Define it in the original CREATE migration instead.`,
        );
      }
    }

    const statements: string[] = [];
    for (const name of this.dropColumns) {
      statements.push(`ALTER TABLE ${quote(this.table)} DROP COLUMN ${quote(name)};`);
    }
    for (const column of this.columns) {
      statements.push(`ALTER TABLE ${quote(this.table)} ADD COLUMN ${column.definition()};`);
    }
    statements.push(...this.indexStatements());
    return statements;
  }

  private indexStatements(): string[] {
    const statements: string[] = [];

    for (const column of this.columns) {
      if (column.uniqueFlag) {
        statements.push(this.indexSql([column.name], true));
      }
      if (column.indexFlag) {
        statements.push(this.indexSql([column.name], false));
      }
    }

    for (const index of this.indexes) {
      statements.push(this.indexSql(index.columns, index.unique));
    }

    return statements;
  }

  private indexSql(columns: string[], unique: boolean): string {
    const name = `${this.table}_${columns.join("_")}_${unique ? "unique" : "index"}`;
    const kind = unique ? "CREATE UNIQUE INDEX" : "CREATE INDEX";
    return `${kind} IF NOT EXISTS ${quote(name)} ON ${quote(this.table)} (${columns.map(quote).join(", ")});`;
  }
}
