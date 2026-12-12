/**
 * Scaffolding engine for `create-horrra`.
 *
 * The template comes from one of these, in order:
 *   1. `--template=<dir|git-url|npm-version>`
 *   2. the `HORRRA_TEMPLATE` environment variable
 *   3. the local checkout that contains this package (repository development)
 *   4. the published `horrra` package on npm (default)
 */
import { cp, mkdtemp, readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { writeProvenance } from "./provenance";
import { applyVariant, type Variant } from "./variant";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";

export const PACKAGE = "horrra";
export const DEFAULT_REGISTRY = "https://registry.npmjs.org";
const DEFAULT_TEMPLATE_VERSION = "latest";

const DEFAULT_GITIGNORE = `# dependencies
node_modules/

# local database and storage
storage/

# env and secrets
.env
.env.*
!.env.example
.dev.vars

# build output
dist/
coverage/
.wrangler/
*.log
.DS_Store
`;

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".wrangler",
  "dist",
  "coverage",
  ".turbo",
  // The framework ships as @horrra/core; a local checkout is handled below.
  "packages",
]);
const SKIP_FILES = [/^\.env$/, /^\.env\.(?!example$).+$/, /^\.dev\.vars$/, /^\.horrra\.json$/, /\.sqlite$/, /\.sqlite-.*$/, /\.db$/, /\.log$/, /^tsconfig\.tsbuildinfo$/, /^worker-configuration\.d\.ts$/];
const SKIP_PATHS = [".github/workflows/release.yml", ".github/workflows/release-create.yml", ".github/workflows/release-core.yml"];

export class ScaffoldError extends Error {}

export interface CreateOptions {
  name: string;
  dir: string;
  template?: string;
  install: boolean;
  git: boolean;
  force: boolean;
  registry?: string;
  variant: Variant;
}

export interface Template {
  dir: string;
  label: string;
  cleanup?: () => Promise<void>;
}

function isRemote(source: string): boolean {
  return /^(https?|git|ssh):\/\//.test(source) || /^git@/.test(source) || /^gh:/.test(source);
}

export function isNpmSpec(source: string): boolean {
  return /^(npm:)?horrra(@.+)?$/.test(source) || /^(npm:)?(latest|\d+\.\d+\.\d+(-[\w.]+)?)$/.test(source);
}

export function versionFromSpec(source: string): string {
  const withoutPrefix = source.replace(/^npm:/, "");
  const withoutName = withoutPrefix.replace(/^horrra@?/, "");
  return withoutName || DEFAULT_TEMPLATE_VERSION;
}

export async function looksLikeTemplate(dir: string): Promise<boolean> {
  if (!existsSync(join(dir, "package.json")) || !existsSync(join(dir, "app", "Kernel.ts"))) {
    return false;
  }

  try {
    const manifest = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as { name?: string };
    return manifest.name === PACKAGE;
  } catch {
    return false;
  }
}

async function extractTarball(tarball: string, registry: string): Promise<Template> {
  const work = await mkdtemp(join(tmpdir(), "create-horrra-"));
  const cleanup = () => rm(work, { recursive: true, force: true });

  try {
    const response = await fetch(tarball);
    if (!response.ok) throw new ScaffoldError(`Failed to download the template (${response.status})`);

    const archive = join(work, "template.tgz");
    await writeFile(archive, new Uint8Array(await response.arrayBuffer()));

    const target = join(work, "template");
    await mkdir(target, { recursive: true });

    const tar = Bun.spawn(["tar", "-xzf", archive, "-C", target, "--strip-components=1"], {
      stdout: "ignore",
      stderr: "pipe",
    });
    const errors = await Bun.readableStreamToText(tar.stderr as ReadableStream<Uint8Array>);
    if ((await tar.exited) !== 0) {
      throw new ScaffoldError(
        `Could not extract the template archive. Use --template=<dir> instead.\n${errors}`,
      );
    }

    return { dir: target, label: `${PACKAGE} from ${registry}`, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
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

async function fromRegistry(version: string, registry = DEFAULT_REGISTRY): Promise<Template> {
  const url = `${registry.replace(/\/+$/, "")}/${PACKAGE}/${encodeURIComponent(version)}`;
  console.log(`· fetching ${PACKAGE}@${version} from npm ...`);

  const response = await fetch(url);
  if (!response.ok) {
    throw new ScaffoldError(
      `Could not resolve ${PACKAGE}@${version} on npm (${response.status}). ` +
        "Pass --template=<dir|git-url> to use a checkout instead.",
    );
  }

  const manifest = (await response.json()) as { version?: string; dist?: { tarball?: string } };
  const tarball = manifest.dist?.tarball;
  if (!tarball) throw new ScaffoldError(`npm returned no tarball for ${PACKAGE}@${version}`);

  const template = await extractTarball(tarball, registry);
  return { ...template, label: `${PACKAGE}@${manifest.version ?? version}` };
}

async function cloneTemplate(url: string): Promise<Template> {
  const work = await mkdtemp(join(tmpdir(), "create-horrra-git-"));
  const cleanup = () => rm(work, { recursive: true, force: true });

  console.log(`· cloning ${url} ...`);
  const clone = Bun.spawn(["git", "clone", "--depth", "1", url, work], {
    stdout: "ignore",
    stderr: "inherit",
  });

  if ((await clone.exited) !== 0) {
    await cleanup();
    throw new ScaffoldError(`git clone failed for ${url}`);
  }

  return { dir: work, label: url, cleanup };
}

export async function resolveTemplate(
  source?: string,
  registry = DEFAULT_REGISTRY,
): Promise<Template> {
  const explicit = source ?? process.env.HORRRA_TEMPLATE;

  if (explicit) {
    if (isRemote(explicit)) return cloneTemplate(explicit);
    if (isNpmSpec(explicit)) return fromRegistry(versionFromSpec(explicit), registry);

    const local = resolve(explicit);
    if (!(await looksLikeTemplate(local))) {
      throw new ScaffoldError(`"${local}" is not a Horrra template (package.json plus app/Kernel.ts)`);
    }

    return { dir: local, label: local };
  }

  const checkout = resolve(import.meta.dir, "..", "..");
  if (await looksLikeTemplate(checkout)) return { dir: checkout, label: "local checkout" };

  return fromRegistry(DEFAULT_TEMPLATE_VERSION, registry);
}

function isIgnored(relativePath: string, target: string): boolean {
  const name = basename(relativePath);
  if (SKIP_DIRS.has(name)) return true;
  if (SKIP_FILES.some((pattern) => pattern.test(name))) return true;
  if (SKIP_PATHS.some((path) => relativePath.split(sep).join("/").endsWith(path))) return true;

  return relativePath === target || relativePath.startsWith(`${target}${sep}`);
}

export async function copyTemplate(from: string, to: string): Promise<number> {
  const staging = await mkdtemp(join(tmpdir(), "create-horrra-stage-"));

  try {
    await cp(from, staging, {
      recursive: true,
      force: true,
      errorOnExist: false,
      filter: (source) => !isIgnored(source, to),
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
    total += entry.isDirectory() ? await countFiles(join(dir, entry.name)) : 1;
  }
  return total;
}

/**
 * A local checkout carries the framework source. Copy just that package and
 * point the app at it, so `bun install` works offline. Published templates
 * have no packages/ directory and keep the normal semver range.
 */
export async function linkLocalCore(templateDir: string, target: string): Promise<boolean> {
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

export async function rewriteManifest(target: string, name: string): Promise<void> {
  const file = join(target, "package.json");
  const manifest = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;

  manifest.name = name;
  manifest.version = "0.1.0";
  manifest.private = true;
  manifest.description = `${name}: a Horrra application.`;

  for (const key of ["homepage", "repository", "bugs", "keywords", "author", "workspaces"]) {
    delete manifest[key];
  }

  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

export async function writeEnvFile(target: string): Promise<boolean> {
  const example = join(target, ".env.example");
  const env = join(target, ".env");
  if (!existsSync(example) || existsSync(env)) return false;

  await writeFile(env, await readFile(example, "utf8"), "utf8");
  return true;
}

/** The npm tarball cannot ship a .gitignore, so write a sensible one. */
export async function writeGitignore(target: string): Promise<boolean> {
  const file = join(target, ".gitignore");
  if (existsSync(file)) return false;

  await writeFile(file, DEFAULT_GITIGNORE, "utf8");
  return true;
}

export function assertProjectName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    throw new ScaffoldError(
      `Project name "${name}" is invalid. Use letters, digits, dots, dashes, or underscores.`,
    );
  }
}

export async function assertTargetUsable(target: string, force: boolean): Promise<void> {
  if (!existsSync(target)) return;

  const entries = (await readdir(target)).filter((entry) => entry !== ".DS_Store");
  if (entries.length > 0 && !force) {
    const sample = entries.slice(0, 3).join(", ");
    throw new ScaffoldError(
      `Directory ${target} is not empty (${sample}${entries.length > 3 ? ", ..." : ""}). Use --force or pick another name.`,
    );
  }
}

/** Regenerate migration/seeder registries after pruning (fs only, no deps). */
async function rebuildRegistries(target: string): Promise<void> {
  for (const script of ["scripts/build-migrations.ts", "scripts/build-seeders.ts"]) {
    const child = Bun.spawn([process.execPath, "run", join(target, script)], {
      cwd: target,
      stdout: "ignore",
      stderr: "pipe",
    });

    if ((await child.exited) !== 0) {
      const errors = await Bun.readableStreamToText(child.stderr as ReadableStream<Uint8Array>);
      throw new ScaffoldError(`Could not rebuild ${script} after pruning.\n${errors}`);
    }
  }
}

async function run(command: string[], cwd: string): Promise<number> {
  const child = Bun.spawn(command, { cwd, stdout: "inherit", stderr: "inherit" });
  return child.exited;
}

export interface CreateResult {
  target: string;
  files: number;
  template: string;
  variant: Variant;
  installed: boolean;
  gitInitialized: boolean;
}

export async function createProject(options: CreateOptions): Promise<CreateResult> {
  assertProjectName(options.name);

  const target = resolve(options.dir, options.name);
  await assertTargetUsable(target, options.force);

  const template = await resolveTemplate(options.template, options.registry);

  try {
    console.log(`· creating ${target}`);
    const files = await copyTemplate(template.dir, target);

    await rewriteManifest(target, options.name);

    // Minimal drops the demo domain, then the generated registries are rebuilt
    // so they do not point at files that just disappeared.
    const applied = await applyVariant(target, options.variant);
    if (options.variant !== "full") {
      await rebuildRegistries(target);
    }

    const localCore = await linkLocalCore(template.dir, target);
    const envCreated = await writeEnvFile(target);
    const gitignoreCreated = await writeGitignore(target);

    // Provenance lets `horrra upgrade` tell local edits from template changes.
    await writeProvenance(target, {
      version: await templateVersion(template.dir),
      source: template.label,
      variant: applied.variant,
      excluded: applied.excluded,
    });

    let gitInitialized = false;
    if (options.git && !existsSync(join(target, ".git"))) {
      gitInitialized = (await run(["git", "init", "-q"], target)) === 0;
    }

    let installed = false;
    if (options.install) {
      console.log("\n· bun install ...");
      installed = (await run([process.execPath, "install"], target)) === 0;
      if (!installed) console.log("! bun install failed, run it manually inside the project.");
    }

    // The copied view bundle still contains the pruned templates, so rebuild it
    // once dependencies exist. Without an install, `bun run dev` does it.
    if (installed && options.variant !== "full") {
      await run([process.execPath, "run", "build"], target);
    }

    console.log(
      `✓ ${files} files from ${template.label} (${options.variant})` +
        `${envCreated ? ", .env created" : ""}${gitignoreCreated ? ", .gitignore created" : ""}` +
        `${gitInitialized ? ", git initialized" : ""}` +
        `${localCore ? ", @horrra/core linked from the checkout" : ""}`,
    );

    return { target, files, template: template.label, variant: options.variant, installed, gitInitialized };
  } finally {
    await template.cleanup?.();
  }
}

export interface ParsedArgs {
  options: CreateOptions;
  help: boolean;
  version: boolean;
}

/** `--minimal`, `--full`, or `--variant=<name>`; defaults to the full example. */
export function variantFromFlags(flags: string[]): Variant {
  const explicit = flags.find((flag) => flag.startsWith("--variant="))?.slice("--variant=".length);

  if (explicit === "minimal" || explicit === "full" || explicit === "api") return explicit;
  if (flags.includes("--api")) return "api";
  if (flags.includes("--minimal")) return "minimal";

  return "full";
}

export function parseArgs(argv: string[]): ParsedArgs {
  const flags = argv.filter((arg) => arg.startsWith("-"));
  const name = argv.find((arg) => !arg.startsWith("-"));
  const valueOf = (flag: string) => flags.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);

  return {
    help: flags.includes("--help") || flags.includes("-h"),
    version: flags.includes("--version") || flags.includes("-v"),
    options: {
      name: name ?? "",
      dir: valueOf("--dir") ?? process.cwd(),
      template: valueOf("--template"),
      install: !flags.includes("--no-install"),
      git: !flags.includes("--no-git"),
      force: flags.includes("--force"),
      registry: process.env.HORRRA_REGISTRY,
      variant: variantFromFlags(flags),
    },
  };
}
