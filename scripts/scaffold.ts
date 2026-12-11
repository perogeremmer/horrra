#!/usr/bin/env bun
/**
 * Scaffold proyek Horrra dari checkout lokal.
 *
 *   bun run scaffold my-app
 *   bun run scaffold my-app --dir=~/code
 *   bun run scaffold my-app --template=/path/ke/horrra   (atau git URL)
 *   bun run scaffold my-app --no-install
 *
 * Catatan: membuat proyek BUKAN tugas CLI `horrra` (itu artisan-parity untuk
 * proyek yang sudah ada). Jalur end-user adalah package manager:
 *
 *   bun create perogeremmer/horrra my-app
 *
 * Script ini adalah helper offline/maintainer: menyalin checkout lokal apa
 * adanya (termasuk perubahan yang belum di-commit) dan menjadi mesin untuk
 * paket `create-horrra` nanti.
 *
 * Sumber template, berurutan:
 *   1. `--template=<dir|git-url>` bila diberikan
 *   2. checkout Horrra tempat script ini berada (kalau package.json-nya "horrra")
 *   3. `https://github.com/perogeremmer/horrra.git` (git clone --depth 1)
 *
 * File yang tidak ikut disalin: node_modules, .git, .wrangler, dist, database
 * lokal (storage/*.sqlite), dan .env milik template.
 */
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";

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
]);

const SKIP_FILES = [
  /^\.env$/,
  /^\.env\.(?!example$).+$/,
  /^\.dev\.vars$/,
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
  --dir=<path>           Direktori tujuan (default: cwd)
  --template=<dir|url>   Sumber template (default: checkout ini, lalu GitHub)
  --no-install           Lewati \`bun install\`
  --force                Lanjut walau direktori tujuan sudah terisi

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
      `Nama proyek "${name}" tidak valid. Gunakan huruf, angka, titik, minus, atau garis bawah.`,
    );
  }
}

function isRemote(source: string): boolean {
  return /^(https?|git|ssh):\/\//.test(source) || /^git@/.test(source) || /^gh:/.test(source);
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

  console.log(`· mengunduh template dari ${url} ...`);
  const clone = Bun.spawn(["git", "clone", "--depth", "1", url, dir], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await clone.exited;

  if (code !== 0) {
    await rm(dir, { recursive: true, force: true });
    throw new ScaffoldError(`git clone gagal (exit ${code}). Periksa URL/akses template.`);
  }

  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

async function resolveTemplate(options: Options): Promise<{ dir: string; cleanup?: () => Promise<void> }> {
  if (options.template) {
    if (isRemote(options.template)) return cloneTemplate(options.template);

    const local = resolve(options.template);
    if (!(await looksLikeHorrraTemplate(local))) {
      throw new ScaffoldError(`"${local}" bukan template Horrra (package.json + app/Kernel.ts).`);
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
  if (!exclude) return false;

  // Jangan menyalin direktori tujuan ke dalam dirinya sendiri.
  const resolved = resolve(file);
  return resolved === exclude || resolved.startsWith(`${exclude}${sep}`);
}

/**
 * Salin template lewat direktori staging sementara.
 *
 * `fs.cp` menolak menyalin direktori ke subdirektorinya sendiri
 * (`EINVAL`), jadi hasil salinan bersih dibuat dulu di tmp, baru
 * dipindahkan ke tujuan. Ini juga membuat hitungan file akurat.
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
    throw new ScaffoldError(`${target} sudah ada dan bukan direktori.`);
  }

  const entries = (await readdir(target)).filter((entry) => entry !== ".DS_Store");
  if (entries.length > 0 && !force) {
    throw new ScaffoldError(
      `Direktori ${target} sudah terisi (${entries.slice(0, 3).join(", ")}${entries.length > 3 ? ", ..." : ""}). Pakai --force atau pilih nama lain.`,
    );
  }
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
    console.log("! bun install gagal, jalankan manual di dalam proyek.");
  }
}

const options = parseArgs(process.argv.slice(2));

try {
  assertProjectName(options.name);

  const target = resolve(options.dir, options.name);
  await assertTargetUsable(target, options.force);

  const template = await resolveTemplate(options);

  try {
    console.log(`· membuat ${target}`);
    const total = await copyTemplate(template.dir, target, target);
    await rewriteManifest(target, options.name);
    await createEnvFile(target);

    console.log(`✓ ${total} file disalin dari ${template.dir}`);
  } finally {
    await template.cleanup?.();
  }

  if (options.install) await installDependencies(target);

  console.log(`
✓ proyek "${options.name}" siap di ${target}

  cd ${options.name}
  git init            # template tidak membawa .git
${options.install ? "" : "  bun install\n"}  bun run dev        # http://localhost:3000
  bun run migrate     # jalankan migration
  bun run seed        # data contoh
  bun run make:model Post

  Dokumentasi lengkap ada di README.md.
`);
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}
