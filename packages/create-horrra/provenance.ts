/**
 * Write `.horrra.json`, the provenance of a scaffolded project.
 *
 * The format mirrors `app/Upgrade/manifest.ts` in the template. It is kept
 * here as a small standalone copy because this package ships on its own and
 * cannot import from the template it copies.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, posix, sep } from "node:path";

export const MANIFEST_FILE = ".horrra.json";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".wrangler",
  "dist",
  "coverage",
  ".turbo",
  ".idea",
  ".vscode-test",
  "storage",
  "packages",
  "resources/views/generated",
]);

const IGNORED_PATHS = [
  ".github/workflows/release.yml",
  ".github/workflows/release-create.yml",
  ".github/workflows/release-core.yml",
  // Generated registries: `bun run build` recreates them, an upgrade must not.
  "database/migrations/index.ts",
  "database/seeders/index.ts",
];

const IGNORED_FILES = [
  /^\.env$/,
  /^\.env\.(?!example$).+$/,
  /^\.gitignore$/,
  /^\.dev\.vars$/,
  /^\.horrra\.json$/,
  /^\.DS_Store$/,
  /\.sqlite$/,
  /\.sqlite-.*$/,
  /\.db$/,
  /\.log$/,
  /^bun\.lock$/,
  /^bun\.lockb$/,
  /^tsconfig\.tsbuildinfo$/,
  /^worker-configuration\.d\.ts$/,
  /\.new$/,
  /\.bak$/,
];

function isTracked(relativePath: string): boolean {
  const normalized = relativePath.split(sep).join(posix.sep);
  const name = normalized.split("/").pop() ?? normalized;
  if (IGNORED_FILES.some((pattern) => pattern.test(name))) return false;
  if (IGNORED_PATHS.includes(normalized)) return false;

  // Directory entries can be a single segment (node_modules) or a path
  // (resources/views/generated), so both forms are checked.
  if (normalized.split("/").some((segment) => IGNORED_DIRS.has(segment))) return false;

  return ![...IGNORED_DIRS].some(
    (dir) => dir.includes("/") && (normalized === dir || normalized.startsWith(`${dir}/`)),
  );
}

async function walk(root: string): Promise<string[]> {
  const found: string[] = [];

  async function visit(dir: string, prefix: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!isTracked(relative)) continue;

      if (entry.isDirectory()) await visit(join(dir, entry.name), relative);
      else if (entry.isFile()) found.push(relative);
    }
  }

  await visit(root, "");
  return found.sort();
}

export async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};

  for (const relative of await walk(root)) {
    const content = await readFile(join(root, relative), "utf8");
    files[relative] = createHash("sha256").update(content, "utf8").digest("hex");
  }

  return files;
}

export interface ProvenanceInput {
  version: string;
  source?: string;
  /** "full" (default) or "minimal": the starter variant this project used. */
  variant?: string;
  /** Template paths intentionally left out, so an upgrade never adds them back. */
  excluded?: string[];
}

/** Record the template version and the hash of every delivered file. */
export async function writeProvenance(target: string, input: ProvenanceInput): Promise<void> {
  const manifest = JSON.parse(await readFile(join(target, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const files = await snapshot(target);

  await writeFile(
    join(target, MANIFEST_FILE),
    `${JSON.stringify(
      {
        template: "horrra",
        version: input.version,
        ...(input.variant ? { variant: input.variant } : {}),
        ...(input.excluded && input.excluded.length > 0 ? { excluded: input.excluded } : {}),
        ...(input.source ? { source: input.source } : {}),
        createdAt: new Date().toISOString(),
        package: {
          scripts: manifest.scripts ?? {},
          dependencies: manifest.dependencies ?? {},
          devDependencies: manifest.devDependencies ?? {},
        },
        files,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}
