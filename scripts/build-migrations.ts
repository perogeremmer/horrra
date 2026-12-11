/**
 * Generate `database/migrations/index.ts` dari semua file migration.
 *
 * Konvensi: nama file menentukan urutan (`0001_create_users.ts`).
 * Tidak perlu lagi mengedit registry manual — cukup jalankan:
 *
 *   bun run build:migrations
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const ROOT = process.env.HORRRA_ROOT ?? join(import.meta.dir, "..");
const MIGRATIONS_DIR = join(ROOT, "database", "migrations");
const OUT_FILE = join(MIGRATIONS_DIR, "index.ts");

async function collectMigrationFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".ts")) continue;
    if (entry.name === "index.ts" || entry.name.endsWith(".test.ts")) continue;
    files.push(join(dir, entry.name));
  }

  return files;
}

function identifierFor(name: string, index: number): string {
  const camel = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part, position) =>
      position === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join("");
  // Index menjaga nama tetap unik walau ada file dengan nama mirip.
  return `migration_${camel}_${index}`;
}

const files = (await collectMigrationFiles(MIGRATIONS_DIR)).sort((a, b) =>
  a.localeCompare(b),
);

const entries: { exportName: string; importPath: string; fileName: string }[] = [];

for (const [index, file] of files.entries()) {
  const relativePath = relative(MIGRATIONS_DIR, file).split(sep).join("/");
  const fileName = relativePath.replace(/\.ts$/, "");
  entries.push({
    exportName: identifierFor(fileName, index),
    importPath: `./${fileName}`,
    fileName,
  });
}

const header = [
  "// AUTO-GENERATED oleh scripts/build-migrations.ts — JANGAN diedit manual.",
  "// Tambahkan file migration baru, lalu jalankan `bun run build:migrations`.",
  "",
  'import type { Migration } from "../../app/Database/Migrator";',
  "",
].join("\n");

const imports = entries
  .map((entry) => `import { migration as ${entry.exportName} } from "${entry.importPath}";`)
  .join("\n");

const list = entries.map((entry) => `  ${entry.exportName},`).join("\n");

const output = `${header}${imports}\n\nexport const migrations: Migration[] = [\n${list}\n];\n`;

await mkdir(MIGRATIONS_DIR, { recursive: true });

let previous = "";
try {
  previous = await readFile(OUT_FILE, "utf8");
} catch {
  // file belum ada
}

if (previous !== output) {
  await writeFile(OUT_FILE, output, "utf8");
  console.log(`✓ ${entries.length} migration terdaftar -> database/migrations/index.ts`);
} else {
  console.log(`✓ ${entries.length} migration sudah terdaftar (up-to-date)`);
}
