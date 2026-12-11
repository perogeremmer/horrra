/**
 * Precompile semua file .eta menjadi FUNGSI JS murni.
 *
 * Kenapa precompile? Eta secara default meng-compile template saat runtime
 * dengan `new Function(...)`, dan Cloudflare Workers melarang code generation
 * (`EvalError: Code generation from strings disallowed`). Jadi kita compile
 * di build time dan commit hasilnya sebagai modul TypeScript biasa.
 *
 * Jalankan: `bun run build:views` (otomatis oleh dev/test/deploy).
 */
import { Eta } from "eta";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { etaOptions } from "../app/Views/engine";

const VIEWS_DIR = join(import.meta.dir, "..", "resources", "views");
const OUT_FILE = join(VIEWS_DIR, "generated", "templates.ts");

async function collectEtaFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name === "generated") continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectEtaFiles(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith(".eta")) {
      files.push(fullPath);
    }
  }

  return files;
}

const eta = new Eta(etaOptions);
const files = (await collectEtaFiles(VIEWS_DIR)).sort();

const functions: { name: string; id: string; body: string }[] = [];

for (const [index, file] of files.entries()) {
  const name = relative(VIEWS_DIR, file).split(sep).join("/");
  const source = await readFile(file, "utf8");
  const body = eta.compileToString(source, { async: false });
  functions.push({ name, id: `template${index}`, body });
}

const header = [
  "// AUTO-GENERATED oleh scripts/build-views.ts — JANGAN diedit manual.",
  "// Jalankan `bun run build:views` setelah mengubah file .eta.",
  "//",
  "// Template sudah dikompilasi menjadi fungsi (tanpa `new Function`),",
  "// sehingga aman berjalan di Cloudflare Workers.",
  "// @ts-nocheck — kode hasil generate, bukan ditulis tangan.",
  "",
].join("\n");

const definitions = functions
  .map(
    ({ id, body }) =>
      `const ${id} = function (it, options) {\n${body}\n};`,
  )
  .join("\n\n");

const registry = `\nexport const templates = {\n${functions
  .map(({ name, id }) => `  ${JSON.stringify(name)}: ${id},`)
  .join("\n")}\n};\n`;

await mkdir(join(VIEWS_DIR, "generated"), { recursive: true });

const output = `${header}\n${definitions}\n${registry}`;

let previous = "";
try {
  previous = await readFile(OUT_FILE, "utf8");
} catch {
  // file belum ada
}

if (previous !== output) {
  await writeFile(OUT_FILE, output, "utf8");
  console.log(`✓ ${files.length} view ter-precompile -> resources/views/generated/templates.ts`);
} else {
  console.log(`✓ ${files.length} view sudah up-to-date`);
}
