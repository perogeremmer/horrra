/**
 * Generate `database/seeders/index.ts` dari semua file seeder.
 *
 * Konvensi: setiap file seeder meng-export class turunan `Seeder`
 * (`export class PostSeeder extends Seeder`), dan `DatabaseSeeder`
 * memanggil seeder lain secara eksplisit.
 *
 * Tidak perlu lagi mengedit registry manual — cukup jalankan:
 *
 *   bun run build:seeders
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const ROOT = process.env.HORRRA_ROOT ?? join(import.meta.dir, "..");
const SEEDERS_DIR = join(ROOT, "database", "seeders");
const OUT_FILE = join(SEEDERS_DIR, "index.ts");
const BASE_FILE = "Seeder.ts";
const CLASS_PATTERN = /export\s+class\s+([A-Za-z0-9_]+)\s+extends\s+Seeder\b/;

interface SeederEntry {
  className: string;
  importPath: string;
}

async function collectSeeders(): Promise<SeederEntry[]> {
  const entries = await readdir(SEEDERS_DIR, { withFileTypes: true }).catch(() => []);
  const found: SeederEntry[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".ts")) continue;
    if (entry.name === BASE_FILE || entry.name === "index.ts") continue;
    if (entry.name.endsWith(".test.ts")) continue;

    const file = join(SEEDERS_DIR, entry.name);
    const source = await readFile(file, "utf8");
    const match = CLASS_PATTERN.exec(source);
    if (!match?.[1]) continue;

    const relativePath = relative(SEEDERS_DIR, file).split(sep).join("/").replace(/\.ts$/, "");
    found.push({ className: match[1], importPath: `./${relativePath}` });
  }

  // DatabaseSeeder selalu di urutan pertama, sisanya alfabetis agar diff stabil.
  return found.sort((a, b) => {
    if (a.className === "DatabaseSeeder") return -1;
    if (b.className === "DatabaseSeeder") return 1;
    return a.className.localeCompare(b.className);
  });
}

const seeders = await collectSeeders();

if (seeders.length === 0) {
  console.log("· tidak ada seeder ditemukan — index.ts tidak diubah");
  process.exit(0);
}

const header = [
  "// AUTO-GENERATED oleh scripts/build-seeders.ts — JANGAN diedit manual.",
  "// Tambahkan file seeder baru, lalu jalankan `bun run build:seeders`.",
  "",
  'import { Seeder } from "./Seeder";',
].join("\n");

const imports = seeders
  .map((seeder) => `import { ${seeder.className} } from "${seeder.importPath}";`)
  .join("\n");

const exported = seeders.map((seeder) => seeder.className);
const reExport = `export { ${[...exported, "Seeder"].join(", ")} };`;

const registry = seeders
  .map((seeder) => `  ${seeder.className}: new ${seeder.className}(),`)
  .join("\n");

const resolver = `/** Registry seeder: \`bun run seed --class=UserSeeder\`. */
export const seeders: Record<string, Seeder> = {
${registry}
};

export function resolveSeeder(name: string): Seeder {
  const seeder = seeders[name];
  if (!seeder) {
    throw new Error(
      \`Seeder "\${name}" tidak ditemukan. Tersedia: \${Object.keys(seeders).join(", ")}\`,
    );
  }
  return seeder;
}
`;

const output = `${header}${imports ? `\n${imports}` : ""}\n\n${reExport}\n\n${resolver}`;

await mkdir(SEEDERS_DIR, { recursive: true });

let previous = "";
try {
  previous = await readFile(OUT_FILE, "utf8");
} catch {
  // file belum ada
}

if (previous !== output) {
  await writeFile(OUT_FILE, output, "utf8");
  console.log(`✓ ${seeders.length} seeder terdaftar -> database/seeders/index.ts`);
} else {
  console.log(`✓ ${seeders.length} seeder sudah terdaftar (up-to-date)`);
}
