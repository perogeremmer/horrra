import type { TableSchema } from "../../database/schema";
import { schemaTables } from "../../database/schema";
import type { Row } from "./types";
import type { DatabaseDriver } from "./types";

export interface SchemaMismatch {
  table: string;
  /** Declared in database/schema.ts but missing from the database. */
  missing: string[];
  /** Present in the database but not declared (usually a forgotten type). */
  extra: string[];
  missingTable: boolean;
}

interface TableInfoRow extends Row {
  name: string;
}

async function actualColumns(db: DatabaseDriver, table: string): Promise<string[] | null> {
  try {
    // PRAGMA works on bun:sqlite and D1 and never touches user data.
    const rows = await db.query<TableInfoRow>(`PRAGMA table_info("${table.replace(/"/g, "")}")`);
    if (rows.length === 0) return null;
    return rows.map((row) => String(row.name)).sort();
  } catch {
    return null;
  }
}

/**
 * Compare the declared schema with the live database.
 *
 * This is what catches drift between `database/schema.ts` (and therefore the
 * model types) and the migrations. Run it in CI after migrating a fresh
 * database: `bun run schema:check`.
 */
export async function checkSchema(
  db: DatabaseDriver,
  tables: Readonly<Record<string, TableSchema>> = schemaTables,
): Promise<SchemaMismatch[]> {
  const mismatches: SchemaMismatch[] = [];

  for (const schema of Object.values(tables)) {
    const declared = [...schema.columns].map(String).sort();
    const actual = await actualColumns(db, schema.name);

    if (actual === null) {
      mismatches.push({ table: schema.name, missing: declared, extra: [], missingTable: true });
      continue;
    }

    const missing = declared.filter((column) => !actual.includes(column));
    const extra = actual.filter((column) => !declared.includes(column));

    if (missing.length > 0 || extra.length > 0) {
      mismatches.push({ table: schema.name, missing, extra, missingTable: false });
    }
  }

  return mismatches;
}

export function formatMismatches(mismatches: SchemaMismatch[]): string {
  return mismatches
    .map((item) => {
      if (item.missingTable) {
        return `  ${item.table}: table is missing (run the migrations, or declare it correctly)`;
      }

      const parts: string[] = [];
      if (item.missing.length > 0) parts.push(`missing in database: ${item.missing.join(", ")}`);
      if (item.extra.length > 0) parts.push(`not declared in database/schema.ts: ${item.extra.join(", ")}`);

      return `  ${item.table}: ${parts.join("; ")}`;
    })
    .join("\n");
}
