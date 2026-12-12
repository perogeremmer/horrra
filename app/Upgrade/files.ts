/**
 * File walking and hashing for the upgrade diff.
 *
 * Only template owned paths are tracked. Local state (env files, the SQLite
 * database, uploads, dependencies, and build output) is never compared.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, posix, sep } from "node:path";
import { sha256 } from "@horrra/core/Support/hash";

export const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".wrangler",
  "dist",
  "coverage",
  ".turbo",
  ".idea",
  ".vscode-test",
  "storage",
  // The framework is a dependency; a local copy must never enter the diff.
  "packages",
]);

/** Starter-only automation that must never land in (or be added to) an app. */
export const IGNORED_PATHS = [
  ".github/workflows/release.yml",
  ".github/workflows/release-create.yml",
  ".github/workflows/release-core.yml",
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

export function isTracked(relativePath: string): boolean {
  const normalized = relativePath.split(sep).join(posix.sep);
  const name = normalized.split("/").pop() ?? normalized;
  if (IGNORED_FILES.some((pattern) => pattern.test(name))) return false;
  if (IGNORED_PATHS.includes(normalized)) return false;

  return !normalized.split("/").some((segment) => IGNORED_DIRS.has(segment));
}

/** Every tracked file in `root`, as sorted posix relative paths. */
export async function walkFiles(root: string): Promise<string[]> {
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

/** `<path>.new` files left over from an earlier upgrade that nobody resolved. */
export async function pendingConflicts(root: string): Promise<string[]> {
  const found: string[] = [];

  async function visit(dir: string, prefix: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (relative.split("/").some((segment) => IGNORED_DIRS.has(segment))) continue;

      if (entry.isDirectory()) {
        await visit(join(dir, entry.name), relative);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith(".new")) continue;

      const original = relative.slice(0, -".new".length);
      if (isTracked(original)) found.push(original);
    }
  }

  await visit(root, "");
  return found.sort();
}

export async function hashFile(path: string): Promise<string> {
  return sha256(await readFile(path, "utf8"));
}

/** Map of relative path to sha256 for every tracked file in `root`. */
export async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};

  for (const relative of await walkFiles(root)) {
    files[relative] = await hashFile(join(root, relative));
  }

  return files;
}
