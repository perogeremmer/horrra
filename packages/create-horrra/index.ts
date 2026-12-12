#!/usr/bin/env bun
/**
 * create-horrra
 *
 * `bun create horrra my-app` runs this package. It downloads the `horrra`
 * template (or uses a local checkout) and prepares a project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { createProject, parseArgs, ScaffoldError } from "./scaffold";
import type { Variant } from "./variant";

function version(): string {
  try {
    const manifest = JSON.parse(
      readFileSync(join(import.meta.dir, "package.json"), "utf8"),
    ) as { version?: string };
    return manifest.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function usage(): void {
  console.log(`
create-horrra ${version()}: scaffold a Horrra project

Usage:
  bun create horrra <name> [options]
  bunx create-horrra <name> [options]

Options:
  --dir=<path>            where to create the project (default: current directory)
  --template=<dir|url>    template source (default: horrra from npm)
  --template=horrra@0.4.0 pin a published version
  --no-install            skip bun install
  --no-git                skip git init
  --force                 continue when the target directory is not empty
  --minimal               framework + auth only, no demo domain
  --api                   JSON only: no HTML layer, no demo domain
  --full                  framework + auth + the demo domain (default)

Variants:
  full     (default) users, posts, uploads, notifications, jobs, plus auth
  minimal  framework + auth only; no posts, uploads, notifications, jobs, or users CRUD
  api      JSON only: minimal plus no views, no web routes, no HTML error pages

  Without a flag, an interactive terminal is asked which one to use. Anything
  else (CI, pipes) defaults to full.

Examples:
  bun create horrra my-app
  bun create horrra api --dir=~/code --minimal
  bunx create-horrra shop --template=./horrra --full
`);
}

const parsed = parseArgs(process.argv.slice(2));

if (parsed.version) {
  console.log(`create-horrra ${version()}`);
  process.exit(0);
}

if (parsed.help) {
  usage();
  process.exit(0);
}

if (!parsed.options.name) {
  usage();
  process.exit(1);
}

/**
 * Ask for the variant when the user is at a terminal and did not pass a flag.
 * Non-interactive runs (CI, pipes, `bun create` from a script) never block and
 * get the full example, which is what earlier versions always produced.
 */
async function chooseVariant(explicit: boolean): Promise<Variant> {
  const flags = process.argv.slice(2);
  if (
    explicit ||
    flags.includes("--full") ||
    flags.includes("--minimal") ||
    flags.includes("--api")
  ) {
    return parsed.options.variant;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) return "full";

  const rl = createInterface({ input: process.stdin, output: process.stdout });

  try {
    const answer = await rl.question(`
Which starter do you want?

  1) full     framework + auth + posts, uploads, notifications, jobs, users CRUD
  2) minimal  framework + auth only, no demo domain
  3) api      JSON only: no views, no web routes, no demo domain

Choose [1/2/3] (default: 1): `);

    const choice = answer.trim().toLowerCase();
    if (choice === "2" || choice === "minimal") return "minimal";
    if (choice === "3" || choice === "api") return "api";

    return "full";
  } finally {
    rl.close();
  }
}

try {
  const variant = await chooseVariant(
    process.argv.slice(2).some((arg) => arg.startsWith("--variant=")),
  );
  const result = await createProject({ ...parsed.options, variant });
  const { name } = parsed.options;

  console.log(`
✓ project "${name}" is ready in ${result.target}

  cd ${name}
${result.installed ? "" : "  bun install\n"}${result.gitInitialized ? "" : "  git init\n"}  bun run dev        # http://localhost:3000
  bun run migrate    # apply database migrations${result.variant === "full" ? "\n  bun run seed       # example data\n  bun run make:model Post" : "\n  bun run seed       # example users"}

  Full documentation is in README.md.
`);
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}
