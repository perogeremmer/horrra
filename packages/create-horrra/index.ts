#!/usr/bin/env bun
/**
 * create-horrra
 *
 * `bun create horrra my-app` runs this package. It downloads the `horrra`
 * template (or uses a local checkout) and prepares a project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createProject, parseArgs, ScaffoldError } from "./scaffold";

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

Examples:
  bun create horrra my-app
  bun create horrra api --dir=~/code --no-install
  bunx create-horrra shop --template=./horrra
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

try {
  const result = await createProject(parsed.options);
  const { name } = parsed.options;

  console.log(`
✓ project "${name}" is ready in ${result.target}

  cd ${name}
${result.installed ? "" : "  bun install\n"}${result.gitInitialized ? "" : "  git init\n"}  bun run dev        # http://localhost:3000
  bun run migrate    # apply database migrations
  bun run seed       # example data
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
