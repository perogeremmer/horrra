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

export type Variant = "full" | "minimal";

export const VARIANTS: Variant[] = ["full", "minimal"];

/** Files shipped in a scaffolded project, whatever the template contained. */
const KEPT_TESTS = new Set(["tests/example.test.ts", "tests/helpers.ts"]);

export interface VariantManifest {
  /** Files removed in this variant, relative to the project root. */
  files: string[];
  /** Directories removed in this variant. */
  dirs: string[];
  /** Keep only these test files (the rest of tests/ is template development). */
  trimTests?: boolean;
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
};

export function manifestFor(variant: Variant): VariantManifest | null {
  return variant === "minimal" ? MINIMAL : null;
}

const MARKER = /^\s*(?:\/\/|<!--)\s*@demo:(start|end)\s*(?:-->)?\s*$/;

/** Remove every `@demo:start` ... `@demo:end` block, including the markers. */
export function stripDemoBlocks(content: string): string {
  const lines = content.split("\n");
  const kept: string[] = [];
  let inside = false;

  for (const line of lines) {
    const match = MARKER.exec(line);

    if (match?.[1] === "start") {
      inside = true;
      continue;
    }

    if (match?.[1] === "end") {
      inside = false;
      continue;
    }

    if (!inside) kept.push(line);
  }

  return kept.join("\n");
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
    const next = stripDemoBlocks(content);

    if (next !== content) {
      await writeFile(path, next, "utf8");
      stripped.push(file);
    }
  }

  return { variant, excluded: excluded.sort(), stripped };
}
