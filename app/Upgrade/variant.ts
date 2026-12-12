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

const MARKER = /^\s*(?:\/\/|<!--)\s*@demo:(start|end)\s*(?:-->)?\s*$/;
const MARKED_FILE = /\.(ts|eta|md)$/;

/** Remove every `@demo:start` ... `@demo:end` block, including the markers. */
export function stripDemoBlocks(content: string): string {
  const kept: string[] = [];
  let inside = false;

  for (const line of content.split("\n")) {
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

export function hasDemoMarkers(content: string): boolean {
  return /@demo:(start|end)/.test(content);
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
  if (variant !== "minimal") return { dir };

  const work = await mkdtemp(join(tmpdir(), "horrra-upgrade-variant-"));
  const target = join(work, "template");

  await cp(dir, target, { recursive: true });

  for (const file of await walkFiles(target)) {
    if (!MARKED_FILE.test(file)) continue;

    const path = join(target, file);
    const content = await readFile(path, "utf8");
    if (!hasDemoMarkers(content)) continue;

    await writeFile(path, stripDemoBlocks(content), "utf8");
  }

  return { dir: target, cleanup: () => rm(work, { recursive: true, force: true }) };
}
