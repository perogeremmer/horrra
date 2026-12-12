/**
 * Resolve where a template version comes from.
 *
 * Accepted specs:
 *   - an existing directory (`./template`, `/path/to/checkout`)
 *   - an npm version (`latest`, `0.7.0`, `horrra@0.7.0`, `npm:horrra@0.7.0`)
 *   - a git URL, optionally with a ref (`https://host/repo.git#v0.7.0`)
 */
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const PACKAGE = "horrra";
export const DEFAULT_REGISTRY = "https://registry.npmjs.org";

export class UpgradeSourceError extends Error {}

export interface ResolvedSource {
  dir: string;
  label: string;
  version: string;
  cleanup?: () => Promise<void>;
}

function isRemote(source: string): boolean {
  return /^(https?|git|ssh):\/\//.test(source) || /^git@/.test(source) || /^gh:/.test(source);
}

function isNpmSpec(source: string): boolean {
  return (
    /^(npm:)?horrra(@.+)?$/.test(source) ||
    /^(npm:)?(latest|\d+\.\d+\.\d+(-[\w.]+)?)$/.test(source)
  );
}

function versionFromSpec(source: string): string {
  return source.replace(/^npm:/, "").replace(/^horrra@?/, "") || "latest";
}

export async function looksLikeTemplate(dir: string): Promise<boolean> {
  if (!existsSync(join(dir, "package.json")) || !existsSync(join(dir, "app", "Kernel.ts"))) {
    return false;
  }

  try {
    const parsed = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
      name?: string;
    };
    return parsed.name === PACKAGE;
  } catch {
    return false;
  }
}

export async function readVersion(dir: string): Promise<string> {
  try {
    const parsed = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
      version?: string;
    };
    return parsed.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

async function extractTarball(tarball: string): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const work = await mkdtemp(join(tmpdir(), "horrra-upgrade-"));
  const cleanup = () => rm(work, { recursive: true, force: true });

  try {
    const response = await fetch(tarball);
    if (!response.ok) {
      throw new UpgradeSourceError(`Could not download the template tarball (${response.status})`);
    }

    const archive = join(work, "template.tgz");
    await writeFile(archive, new Uint8Array(await response.arrayBuffer()));

    const dir = join(work, "template");
    await mkdir(dir, { recursive: true });

    const tar = Bun.spawn(["tar", "-xzf", archive, "-C", dir, "--strip-components=1"], {
      stdout: "ignore",
      stderr: "pipe",
    });
    const errors = await Bun.readableStreamToText(tar.stderr as ReadableStream<Uint8Array>);

    if ((await tar.exited) !== 0) {
      throw new UpgradeSourceError(`Could not extract the template archive.\n${errors}`);
    }

    return { dir, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

async function fromRegistry(version: string, registry: string): Promise<ResolvedSource> {
  const url = `${registry.replace(/\/+$/, "")}/${PACKAGE}/${encodeURIComponent(version)}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new UpgradeSourceError(
      `Could not resolve ${PACKAGE}@${version} on npm (${response.status}). ` +
        "Pass --to=<dir> to use a checkout instead.",
    );
  }

  const manifest = (await response.json()) as { version?: string; dist?: { tarball?: string } };
  const tarball = manifest.dist?.tarball;
  if (!tarball) throw new UpgradeSourceError(`npm returned no tarball for ${PACKAGE}@${version}`);

  const extracted = await extractTarball(tarball);
  return {
    dir: extracted.dir,
    label: `${PACKAGE}@${manifest.version ?? version}`,
    version: manifest.version ?? version,
    cleanup: extracted.cleanup,
  };
}

async function fromGit(source: string): Promise<ResolvedSource> {
  const [url, ref] = source.split("#");
  if (!url) throw new UpgradeSourceError(`Invalid git source: ${source}`);

  const work = await mkdtemp(join(tmpdir(), "horrra-upgrade-git-"));
  const cleanup = () => rm(work, { recursive: true, force: true });

  const args = ["git", "clone", "--depth", "1"];
  if (ref) args.push("--branch", ref);
  args.push(url, work);

  const clone = Bun.spawn(args, { stdout: "ignore", stderr: "inherit" });
  if ((await clone.exited) !== 0) {
    await cleanup();
    throw new UpgradeSourceError(`git clone failed for ${source}`);
  }

  return {
    dir: work,
    label: ref ? `${url}#${ref}` : url,
    version: await readVersion(work),
    cleanup,
  };
}

export async function resolveSource(
  spec: string,
  registry = DEFAULT_REGISTRY,
): Promise<ResolvedSource> {
  if (isRemote(spec)) return fromGit(spec);

  if (existsSync(spec)) {
    const dir = resolve(spec);
    if (!(await looksLikeTemplate(dir))) {
      throw new UpgradeSourceError(`"${dir}" is not a Horrra template (package.json plus app/Kernel.ts)`);
    }

    return { dir, label: dir, version: await readVersion(dir) };
  }

  if (isNpmSpec(spec)) return fromRegistry(versionFromSpec(spec), registry);

  throw new UpgradeSourceError(
    `Cannot read "${spec}". Pass a directory, an npm version (latest, 0.7.0), or a git URL.`,
  );
}
