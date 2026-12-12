#!/usr/bin/env bun
/**
 * Scaffold a Horrra project from a local checkout.
 *
 *   bun run scaffold my-app
 *   bun run scaffold my-app --dir=~/code
 *   bun run scaffold my-app --template=/path/to/horrra   (or a git URL)
 *   bun run scaffold my-app --no-install
 *
 * Note: creating projects is NOT what the `horrra` CLI does (that is the
 * artisan-parity tool for existing projects). The end-user path is the
 * package manager:
 *
 *   bun create perogeremmer/horrra my-app
 *
 * This script is an offline/maintainer helper: it copies the local checkout
 * as-is (including uncommitted changes) and will become the engine behind the
 * `create-horrra` package later on.
 *
 * Template source, in order:
 *   1. `--template=<dir|git-url>` when provided
 *   2. the Horrra checkout this script lives in (when its package.json is "horrra")
 *   3. `https://github.com/perogeremmer/horrra.git` (git clone --depth 1)
 *
 * Files that are not copied: node_modules, .git, .wrangler, dist, local
 * databases (storage/*.sqlite), and the template's own .env.
 */
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { buildManifest, writeManifest } from "../app/Upgrade/manifest";

const DEFAULT_TEMPLATE_URL = "https://github.com/perogeremmer/horrra.git";
const CLI_ROOT = join(import.meta.dir, "..");

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".wrangler",
  "dist",
  "coverage",
  ".turbo",
  ".idea",
  ".vscode-test",
  // The framework ships as @horrra/core; a local checkout is linked below.
  "packages",
]);

const SKIP_FILES = [
  /^\.env$/,
  /^\.env\.(?!example$).+$/,
  /^\.dev\.vars$/,
  /^\.horrra\.json$/,
  /\.sqlite$/,
  /\.sqlite-.*$/,
  /\.db$/,
  /\.log$/,
  /^tsconfig\.tsbuildinfo$/,
  /^worker-configuration\.d\.ts$/,
];

class ScaffoldError extends Error {}

interface Options {
  name: string;
  dir: string;
  template?: string;
  install: boolean;
  force: boolean;
}

function usage(): void {
  console.log(`
bun run scaffold: create a Horrra project from this checkout (offline helper)

Usage:
  bun run scaffold <name> [options]

Options:
  --dir=<path>           Target directory (default: cwd)
  --template=<dir|url>   Template source (default: this checkout, then GitHub)
  --no-install           Skip \`bun install\`
  --force                Continue even when the target directory is not empty

Examples:
  bun run scaffold my-app
  bun run scaffold api --dir=~/code --no-install
  bun run scaffold shop --template=git@github.com:perogeremmer/horrra.git

End users should create projects through Bun instead:
  bun create perogeremmer/horrra my-app
`);
}

function parseArgs(argv: string[]): Options {
  const flags = argv.filter((arg) => arg.startsWith("--"));
  const name = argv.find((arg) => !arg.startsWith("--"));
  const dirArg = flags.find((arg) => arg.startsWith("--dir="));
  const templateArg = flags.find((arg) => arg.startsWith("--template="));

  if (!name) {
    usage();
    process.exit(argv.length === 0 || argv.includes("--help") || argv.includes("-h") ? 0 : 1);
  }

  return {
    name,
    dir: dirArg ? dirArg.slice("--dir=".length) : process.cwd(),
    template: templateArg?.slice("--template=".length),
    install: !flags.includes("--no-install"),
    force: flags.includes("--force"),
  };
}

function assertProjectName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    throw new ScaffoldError(
      `Project name "${name}" is invalid. Use letters, digits, dots, dashes, or underscores.`,
    );
  }
}

function isRemote(source: string): boolean {
  return /^(https?|git|ssh):\/\//.test(source) || /^git@/.test(source) || /^gh:/.test(source);
}

async function templateVersion(dir: string): Promise<string> {
  try {
    const parsed = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
      version?: string;
    };
    return parsed.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

async function looksLikeHorrraTemplate(dir: string): Promise<boolean> {
  const manifest = join(dir, "package.json");
  if (!existsSync(manifest) || !existsSync(join(dir, "app", "Kernel.ts"))) return false;

  try {
    const parsed = JSON.parse(await readFile(manifest, "utf8")) as { name?: string };
    return parsed.name === "horrra";
  } catch {
    return false;
  }
}

async function cloneTemplate(url: string): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "horrra-template-"));

  console.log(`· downloading template from ${url} ...`);
  const clone = Bun.spawn(["git", "clone", "--depth", "1", url, dir], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await clone.exited;

  if (code !== 0) {
    await rm(dir, { recursive: true, force: true });
    throw new ScaffoldError(`git clone failed (exit ${code}). Check the template URL/access.`);
  }

  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

async function resolveTemplate(options: Options): Promise<{ dir: string; cleanup?: () => Promise<void> }> {
  if (options.template) {
    if (isRemote(options.template)) return cloneTemplate(options.template);

    const local = resolve(options.template);
    if (!(await looksLikeHorrraTemplate(local))) {
      throw new ScaffoldError(`"${local}" is not a Horrra template (package.json + app/Kernel.ts).`);
    }
    return { dir: local };
  }

  if (await looksLikeHorrraTemplate(CLI_ROOT)) return { dir: CLI_ROOT };
  return cloneTemplate(DEFAULT_TEMPLATE_URL);
}

function isIgnored(file: string, exclude?: string): boolean {
  const name = basename(file);
  if (SKIP_DIRS.has(name)) return true;
  if (SKIP_FILES.some((pattern) => pattern.test(name))) return true;

  // The starter's own release workflows should not land in a new app.
  const normalized = file.split(sep).join("/");
  if (normalized.includes("/.github/workflows/release")) return true;

  if (!exclude) return false;

  // Never copy the target directory into itself.
  const resolved = resolve(file);
  return resolved === exclude || resolved.startsWith(`${exclude}${sep}`);
}

/**
 * Copy the template through a temporary staging directory.
 *
 * `fs.cp` refuses to copy a directory into one of its own subdirectories
 * (`EINVAL`), so a clean copy is made in tmp first and then moved to the
 * target. This also keeps the file count accurate.
 */
async function copyTemplate(from: string, to: string, exclude?: string): Promise<number> {
  const staging = await mkdtemp(join(tmpdir(), "horrra-stage-"));

  try {
    await cp(from, staging, {
      recursive: true,
      force: true,
      errorOnExist: false,
      filter: (source) => !isIgnored(source, exclude),
    });

    const total = await countFiles(staging);
    await cp(staging, to, { recursive: true, force: true, errorOnExist: false });
    return total;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function countFiles(dir: string): Promise<number> {
  let total = 0;

  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += await countFiles(full);
    else total += 1;
  }

  return total;
}

async function assertTargetUsable(target: string, force: boolean): Promise<void> {
  if (!existsSync(target)) return;

  const info = await stat(target);
  if (!info.isDirectory()) {
    throw new ScaffoldError(`${target} already exists and is not a directory.`);
  }

  const entries = (await readdir(target)).filter((entry) => entry !== ".DS_Store");
  if (entries.length > 0 && !force) {
    throw new ScaffoldError(
      `Directory ${target} is not empty (${entries.slice(0, 3).join(", ")}${entries.length > 3 ? ", ..." : ""}). Use --force or pick another name.`,
    );
  }
}

/**
 * Local checkouts carry the framework source. Copy that package and point the
 * app at it, so `bun install` works without waiting for a publish.
 */
async function linkLocalCore(templateDir: string, target: string): Promise<boolean> {
  const core = join(templateDir, "packages", "core");
  if (!existsSync(join(core, "package.json"))) return false;

  await cp(core, join(target, "packages", "core"), { recursive: true, force: true });

  const file = join(target, "package.json");
  const manifest = JSON.parse(await readFile(file, "utf8")) as {
    dependencies?: Record<string, string>;
  };
  manifest.dependencies = { ...manifest.dependencies, "@horrra/core": "file:./packages/core" };
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return true;
}

async function rewriteManifest(target: string, name: string): Promise<void> {
  const file = join(target, "package.json");
  const manifest = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;

  manifest.name = name;
  manifest.version = "0.1.0";
  manifest.private = true;
  manifest.description = `${name}: a Horrra application.`;

  delete manifest.homepage;
  delete manifest.repository;
  delete manifest.bugs;
  delete manifest.keywords;
  delete manifest.author;
  delete manifest.workspaces;

  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function createEnvFile(target: string): Promise<void> {
  const example = join(target, ".env.example");
  const env = join(target, ".env");
  if (!existsSync(example) || existsSync(env)) return;

  await writeFile(env, await readFile(example, "utf8"), "utf8");
}

async function installDependencies(target: string): Promise<void> {
  console.log("\n· bun install ...");
  const install = Bun.spawn([process.execPath, "install"], {
    cwd: target,
    stdout: "inherit",
    stderr: "inherit",
  });

  if ((await install.exited) !== 0) {
    console.log("! bun install failed, run it manually inside the project.");
  }
}

const options = parseArgs(process.argv.slice(2));

try {
  assertProjectName(options.name);

  const target = resolve(options.dir, options.name);
  await assertTargetUsable(target, options.force);

  const template = await resolveTemplate(options);

  try {
    console.log(`· creating ${target}`);
    const total = await copyTemplate(template.dir, target, target);
    await rewriteManifest(target, options.name);
    const localCore = await linkLocalCore(template.dir, target);
    await createEnvFile(target);

    // Provenance lets `horrra upgrade` tell local edits from template changes.
    const version = await templateVersion(template.dir);
    const manifest = await buildManifest(target, { version, source: template.dir });
    await writeManifest(target, manifest);

    console.log(
      `✓ ${total} files copied from ${template.dir} (template ${version}` +
        `${localCore ? ", @horrra/core linked" : ""})`,
    );
  } finally {
    await template.cleanup?.();
  }

  if (options.install) await installDependencies(target);

  console.log(`
✓ project "${options.name}" is ready in ${target}

  cd ${options.name}
  git init            # the template ships no .git directory
${options.install ? "" : "  bun install\n"}  bun run dev        # http://localhost:3000
  bun run migrate     # run the migrations
  bun run seed        # example data
  bun run make:model Post

  Full documentation is in README.md.
`);
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}
