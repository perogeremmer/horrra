/**
 * Starter variants.
 *
 * There is one template. "minimal" removes the demo domain from a fresh copy,
 * so there is still a single source of truth to maintain and test.
 *
 * Two mechanisms:
 *   - whole files and directories are deleted,
 *   - files keep working because demo wiring sits between `@demo:start` and
 *     `@demo:end` markers, which are stripped.
 *
 * Every removed path is reported back so `.horrra.json` can record it as
 * `excluded`, which is what stops `horrra upgrade` from bringing the demo back.
 */
import { readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Variant = "full" | "minimal" | "api";

export const VARIANTS: Variant[] = ["full", "minimal", "api"];

/** Files shipped in a scaffolded project, whatever the template contained. */
const KEPT_TESTS = new Set(["tests/example.test.ts", "tests/helpers.ts"]);

export interface VariantManifest {
  /** Files removed in this variant, relative to the project root. */
  files: string[];
  /** Directories removed in this variant. */
  dirs: string[];
  /** Keep only these test files (the rest of tests/ is template development). */
  trimTests?: boolean;
  /** Marker tags stripped from the files that stay. */
  tags: string[];
}

export const MINIMAL: VariantManifest = {
  files: [
    "app/Http/Controllers/JobController.ts",
    "app/Http/Controllers/NotificationController.ts",
    "app/Http/Controllers/PostController.ts",
    "app/Http/Controllers/UploadController.ts",
    "app/Http/Controllers/UserController.ts",
    "app/Models/Notification.ts",
    "app/Models/Post.ts",
    "app/Models/Upload.ts",
    "app/Notifications/WelcomeNotification.ts",
    "database/factories/PostFactory.ts",
    "database/factories/UploadFactory.ts",
    "database/migrations/0002_create_posts.ts",
    "database/migrations/0003_create_activity_logs.ts",
    "database/migrations/0006_create_uploads.ts",
    "database/seeders/PostSeeder.ts",
  ],
  dirs: ["resources/views/users"],
  trimTests: true,
  tags: ["demo"],
};

/** API only: the minimal project minus the HTML layer. */
export const API: VariantManifest = {
  files: [
    ...MINIMAL.files,
    "app/Http/Controllers/HomeController.ts",
    "app/Http/Controllers/WebAuthController.ts",
    "routes/web.ts",
  ],
  dirs: [...MINIMAL.dirs, "resources/views"],
  trimTests: true,
  tags: ["demo", "web"],
};

export function manifestFor(variant: Variant): VariantManifest | null {
  if (variant === "minimal") return MINIMAL;
  if (variant === "api") return API;

  return null;
}

/** Marker tags to strip for a variant, in the order they are applied. */
export function tagsForVariant(variant: Variant): string[] {
  return manifestFor(variant)?.tags ?? [];
}

function markerFor(tags: string[]): RegExp {
  const names = tags.join("|");
  return new RegExp(`^\\s*(?://|<!--)\\s*@(${names}):(start|end)\\s*(?:-->)?\\s*$`);
}

/**
 * Remove marker blocks for the given tags, including the marker lines.
 *
 *   stripBlocks(source, ["demo"])        minimal
 *   stripBlocks(source, ["demo", "web"]) api
 */
export function stripBlocks(content: string, tags: string[]): string {
  if (tags.length === 0) return content;

  const marker = markerFor(tags);
  const kept: string[] = [];
  const open = new Set<string>();

  for (const line of content.split("\n")) {
    const match = marker.exec(line);

    if (match?.[2] === "start" && match[1]) {
      open.add(match[1]);
      continue;
    }

    if (match?.[2] === "end" && match[1]) {
      open.delete(match[1]);
      continue;
    }

    if (open.size === 0) kept.push(line);
  }

  return kept.join("\n");
}

/** Backwards compatible helper for the original demo-only marker. */
export function stripDemoBlocks(content: string): string {
  return stripBlocks(content, ["demo"]);
}

async function walk(root: string, prefix = ""): Promise<string[]> {
  const found: string[] = [];

  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await walk(root, relativePath)));
    else if (entry.isFile()) found.push(relativePath);
  }

  return found;
}

export interface ApplyVariantResult {
  variant: Variant;
  /** Paths the scaffold intentionally left out, for `.horrra.json`. */
  excluded: string[];
  stripped: string[];
}

/**
 * Apply a variant to an already copied project.
 * Registries are rebuilt by the caller, because the files they list are gone.
 */
export async function applyVariant(target: string, variant: Variant): Promise<ApplyVariantResult> {
  const manifest = manifestFor(variant);
  if (!manifest) return { variant, excluded: [], stripped: [] };

  const excluded: string[] = [];

  for (const file of manifest.files) {
    await unlink(join(target, file)).catch(() => undefined);
    excluded.push(file);
  }

  for (const dir of manifest.dirs) {
    await rm(join(target, dir), { recursive: true, force: true });
    excluded.push(dir);
  }

  if (manifest.trimTests) {
    const tests = await walk(join(target, "tests")).catch(() => [] as string[]);
    for (const file of tests) {
      const relativePath = `tests/${file}`;
      if (KEPT_TESTS.has(relativePath)) continue;
      await unlink(join(target, relativePath)).catch(() => undefined);
      excluded.push(relativePath);
    }
  }

  const stripped: string[] = [];
  for (const file of await walk(target)) {
    if (!/\.(ts|eta|md)$/.test(file)) continue;

    const path = join(target, file);
    const content = await readFile(path, "utf8");
    const next = stripBlocks(content, manifest.tags);

    if (next !== content) {
      await writeFile(path, next, "utf8");
      stripped.push(file);
    }
  }

  return { variant, excluded: excluded.sort(), stripped };
}
