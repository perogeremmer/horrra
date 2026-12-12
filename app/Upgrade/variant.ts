/**
 * Starter variants on the upgrade side.
 *
 * A minimal project pruned the demo domain, so its files differ from the
 * template on purpose. Before diffing, the target is reduced to the same
 * variant: demo marker blocks are stripped. Excluded files are handled by the
 * planner, this module only handles markers.
 */
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MARKED_FILE = /\.(ts|eta|md)$/;

/** Marker tags removed by each variant. */
const TAGS: Record<string, string[]> = {
  minimal: ["demo"],
  api: ["demo", "web"],
};

function markerFor(tags: string[]): RegExp {
  return new RegExp(
    `^\\s*(?://|<!--)\\s*@(${tags.join("|")}):(start|end)\\s*(?:-->)?\\s*$`,
  );
}

/** Remove marker blocks for the tags that this variant drops. */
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

export function tagsForVariant(variant?: string): string[] {
  return variant ? (TAGS[variant] ?? []) : [];
}

export function hasDemoMarkers(content: string): boolean {
  return /@(demo|web):(start|end)/.test(content);
}

async function walkFiles(root: string, prefix = ""): Promise<string[]> {
  const found: string[] = [];

  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await walkFiles(root, relative)));
    else if (entry.isFile()) found.push(relative);
  }

  return found;
}

export interface PreparedTarget {
  dir: string;
  cleanup?: () => Promise<void>;
}

/**
 * Return the directory to diff against. For a minimal project, a pruned copy of
 * the template is used, so an upstream change is still delivered but without
 * the demo wiring coming back.
 */
export async function prepareTarget(dir: string, variant?: string): Promise<PreparedTarget> {
  const tags = tagsForVariant(variant);
  if (tags.length === 0) return { dir };

  const work = await mkdtemp(join(tmpdir(), "horrra-upgrade-variant-"));
  const target = join(work, "template");

  await cp(dir, target, { recursive: true });

  for (const file of await walkFiles(target)) {
    if (!MARKED_FILE.test(file)) continue;

    const path = join(target, file);
    const content = await readFile(path, "utf8");
    if (!hasDemoMarkers(content)) continue;

    await writeFile(path, stripBlocks(content, tags), "utf8");
  }

  return { dir: target, cleanup: () => rm(work, { recursive: true, force: true }) };
}
