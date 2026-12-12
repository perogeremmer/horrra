#!/usr/bin/env bun
/**
 * Horrra CLI: project management only (Artisan parity).
 *
 * After `bun link` (or `bun run link`), every project command can be
 * called without `bun run`:
 *
 *   horrra run
 *   horrra migrate:status
 *   horrra seed --class=UserSeeder
 *
 * Creating a new project is not this CLI's job, that belongs to `bun create`,
 * just like `composer create-project` is not `php artisan`.
 *
 * This CLI forwards to package.json scripts, so `bun run <script>` keeps
 * working as usual (useful in CI that does not do a global link).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BIN = "horrra";

/** The version is read from package.json so that it never drifts from the release. */
function readVersion(): string {
  const file = join(import.meta.dir, "..", "package.json");

  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { version?: string };
    return parsed.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

const VERSION = readVersion();

const CLI_ROOT = join(import.meta.dir, "..");

/** Internal repo scripts (not project commands), not exposed through the CLI. */
const INTERNAL_SCRIPTS = new Set(["scaffold"]);

/**
 * Commands that run from the CLI's own copy instead of the project's
 * package.json. `upgrade` needs this: a project scaffolded at 0.6.0 has no
 * upgrade script, but the 0.7.0 CLI can still upgrade it.
 */
const BUILT_INS = new Set(["upgrade"]);

interface Command {
  names: string[];
  script: string;
  description: string;
}

const COMMANDS: Command[] = [
  {
    names: ["upgrade"],
    script: "upgrade",
    description: "Diff this project against a newer Horrra template (--to=latest, --apply)",
  },
  { names: ["run", "dev"], script: "dev", description: "Start the dev server with hot reload" },
  { names: ["serve", "start"], script: "start", description: "Start the server without watch" },
  { names: ["build"], script: "build", description: "Rebuild views and the migration/seeder registries" },
  { names: ["build:views"], script: "build:views", description: "Precompile Eta templates" },
  {
    names: ["build:migrations"],
    script: "build:migrations",
    description: "Regenerate database/migrations/index.ts",
  },
  {
    names: ["build:seeders"],
    script: "build:seeders",
    description: "Regenerate database/seeders/index.ts",
  },
  { names: ["make:model"], script: "make:model", description: "Create app/Models/<Name>.ts" },
  {
    names: ["make:controller"],
    script: "make:controller",
    description: "Create app/Http/Controllers/<Name>Controller.ts",
  },
  {
    names: ["make:migration"],
    script: "make:migration",
    description: "Create a migration and refresh the registry",
  },
  {
    names: ["make:seeder"],
    script: "make:seeder",
    description: "Create a seeder and register it",
  },
  { names: ["migrate"], script: "migrate", description: "Apply pending migrations (new batch)" },
  {
    names: ["migrate:status"],
    script: "migrate:status",
    description: "Show applied batches and pending migrations",
  },
  {
    names: ["migrate:rollback"],
    script: "migrate:rollback",
    description: "Roll back the last batch (--step=N for N migrations)",
  },
  {
    names: ["migrate:refresh"],
    script: "migrate:refresh",
    description: "Roll everything back, then migrate again",
  },
  { names: ["migrate:reset"], script: "migrate:reset", description: "Roll everything back" },
  { names: ["db:fresh"], script: "db:fresh", description: "Alias of migrate:refresh" },
  { names: ["seed"], script: "seed", description: "Run DatabaseSeeder (--class=Name for one)" },
  {
    names: ["route:list", "routes"],
    script: "routes",
    description: "List registered routes and their names",
  },
  {
    names: ["schedule"],
    script: "schedule",
    description: "Run scheduled tasks now (--cron=\"0 * * * *\" for one trigger)",
  },
  { names: ["queue:failed"], script: "queue:failed", description: "List failed queue jobs" },
  {
    names: ["queue:retry"],
    script: "queue:retry",
    description: "Retry a failed job (--id=N or --all)",
  },
  { names: ["queue:forget"], script: "queue:forget", description: "Delete one failed job (--id=N)" },
  { names: ["queue:flush"], script: "queue:flush", description: "Delete all failed jobs" },
  {
    names: ["schema:check"],
    script: "schema:check",
    description: "Verify database/schema.ts matches the migrations",
  },
  { names: ["test"], script: "test", description: "Run the test suite" },
  { names: ["typecheck"], script: "typecheck", description: "Type-check with tsc" },
  { names: ["deploy"], script: "deploy", description: "Build and deploy to Cloudflare Workers" },
  {
    names: ["preview"],
    script: "preview",
    description: "Run the local Workers/D1/Queues simulation",
  },
];

const byName = new Map<string, Command>();
for (const command of COMMANDS) {
  for (const name of command.names) byName.set(name, command);
}

function readProjectScripts(): Record<string, string> | undefined {
  const file = join(process.cwd(), "package.json");
  if (!existsSync(file)) return undefined;

  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { scripts?: Record<string, string> };
    return parsed.scripts ?? {};
  } catch {
    return undefined;
  }
}

function printHelp(scripts?: Record<string, string>): void {
  const rows = COMMANDS.map((command) => [
    command.names.join(", "),
    command.description,
  ]);

  const width = Math.max(...rows.map(([names]) => names.length));

  console.log(`
${BIN} ${VERSION}: Laravel-flavored Hono starter for Bun and Cloudflare Workers

Usage:
  ${BIN} <command> [options]

Commands:`);

  for (const [names, description] of rows) {
    console.log(`  ${names.padEnd(width)}  ${description}`);
  }

  const custom = scripts
    ? Object.keys(scripts).filter(
        (name) =>
          !byName.has(name) &&
          !INTERNAL_SCRIPTS.has(name) &&
          !COMMANDS.some((command) => command.script === name),
      )
    : [];

  if (custom.length > 0) {
    console.log(`\nOther package.json scripts:`);
    for (const name of custom) console.log(`  ${name}`);
  }

  console.log(`
Examples:
  ${BIN} upgrade                   # dry run against the latest release
  ${BIN} run                       # bun run dev
  ${BIN} migrate:rollback --step=2 # roll back two migrations
  ${BIN} seed --class=UserSeeder
  ${BIN} make:model Post             # generator, also make:controller, make:migration, make:seeder
  ${BIN} test

Creating a project is not part of this CLI:
  bun create perogeremmer/horrra my-app

Any package.json script also works as \`${BIN} <script>\`.
Run \`${BIN} --version\` to print the CLI version.
`);
}

async function runBuiltIn(name: string, args: string[]): Promise<number> {
  const script = join(CLI_ROOT, "scripts", `${name}.ts`);
  const forwarded = args.some((arg) => arg.startsWith("--project="))
    ? args
    : [`--project=${process.cwd()}`, ...args];

  const child = Bun.spawn([process.execPath, "run", script, ...forwarded], {
    cwd: process.cwd(),
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
    env: process.env,
  });

  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));

  return await child.exited;
}

const [commandName, ...rest] = process.argv.slice(2);

if (!commandName || ["help", "--help", "-h"].includes(commandName)) {
  printHelp(readProjectScripts());
  process.exit(0);
}

if (["--version", "-v"].includes(commandName)) {
  console.log(`${BIN} ${VERSION}`);
  process.exit(0);
}

if (BUILT_INS.has(commandName)) {
  process.exit(await runBuiltIn(commandName, rest));
}

const scripts = readProjectScripts();
const command = byName.get(commandName);

if (!scripts) {
  console.error(
    `No package.json found in ${process.cwd()}.\nRun ${BIN} inside a Horrra project directory.`,
  );
  process.exit(1);
}

const script =
  command?.script ??
  (commandName in scripts && !INTERNAL_SCRIPTS.has(commandName) ? commandName : undefined);

if (!script) {
  console.error(`Unknown command: ${commandName}\n`);
  printHelp(scripts);
  process.exit(1);
}

const child = Bun.spawn([process.execPath, "run", script, ...rest], {
  cwd: process.cwd(),
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
  env: process.env,
});

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));

const code = await child.exited;
process.exit(code);
