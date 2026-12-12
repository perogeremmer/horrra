/**
 * `.horrra.json`: the provenance of a scaffolded project.
 *
 * It records the template version the project started from, the hash of every
 * file as it was delivered, and the package.json maps that existed at that
 * time. The upgrade diff only needs this file plus the target template, so it
 * works offline and does not have to download the old version again.
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { snapshot } from "./files";

export const MANIFEST_FILE = ".horrra.json";
export const TEMPLATE_NAME = "horrra";

export interface PackageSnapshot {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface HorrraManifest {
  template: string;
  version: string;
  /** Git commit of the template when it was known. */
  commit?: string;
  /** Where the template came from: "npm", "local checkout", or a URL. */
  source?: string;
  createdAt: string;
  upgradedAt?: string;
  /** Starter variant: "full" (default) or "minimal". */
  variant?: string;
  /** Template paths the scaffold intentionally left out. Never added back. */
  excluded?: string[];
  package?: PackageSnapshot;
  /** sha256 of every tracked file as delivered. */
  files: Record<string, string>;
}

export interface ManifestInput {
  version: string;
  commit?: string;
  source?: string;
}

async function readPackage(dir: string): Promise<PackageSnapshot | undefined> {
  const file = join(dir, "package.json");
  if (!existsSync(file)) return undefined;

  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as PackageSnapshot;
    return {
      scripts: parsed.scripts ?? {},
      dependencies: parsed.dependencies ?? {},
      devDependencies: parsed.devDependencies ?? {},
    };
  } catch {
    return undefined;
  }
}

/** Build the manifest for a freshly scaffolded project. */
export async function buildManifest(dir: string, input: ManifestInput): Promise<HorrraManifest> {
  return {
    template: TEMPLATE_NAME,
    version: input.version,
    ...(input.commit ? { commit: input.commit } : {}),
    ...(input.source ? { source: input.source } : {}),
    createdAt: new Date().toISOString(),
    package: await readPackage(dir),
    files: await snapshot(dir),
  };
}

export async function writeManifest(dir: string, manifest: HorrraManifest): Promise<void> {
  const { files } = manifest;
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(files).sort()) sorted[key] = files[key] ?? "";

  await writeFile(
    join(dir, MANIFEST_FILE),
    `${JSON.stringify({ ...manifest, files: sorted }, null, 2)}\n`,
    "utf8",
  );
}

export async function readManifest(dir: string): Promise<HorrraManifest | null> {
  const file = join(dir, MANIFEST_FILE);
  if (!existsSync(file)) return null;

  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Partial<HorrraManifest>;
    if (!parsed.version || !parsed.files || typeof parsed.files !== "object") return null;

    return {
      template: parsed.template ?? TEMPLATE_NAME,
      version: parsed.version,
      commit: parsed.commit,
      source: parsed.source,
      createdAt: parsed.createdAt ?? new Date().toISOString(),
      upgradedAt: parsed.upgradedAt,
      variant: parsed.variant,
      excluded: parsed.excluded,
      package: parsed.package,
      files: parsed.files,
    };
  } catch {
    return null;
  }
}
