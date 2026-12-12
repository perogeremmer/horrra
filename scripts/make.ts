#!/usr/bin/env bun
/**
 * `php artisan make:*` style generator.
 *
 *   bun run make:model Post               -> app/Models/Post.ts
 *   bun run make:controller Post          -> app/Http/Controllers/PostController.ts
 *   bun run make:migration create_posts   -> database/migrations/0004_create_posts.ts
 *   bun run make:seeder Post              -> database/seeders/PostSeeder.ts
 *
 * Options:
 *   --force        overwrite an existing file
 *   --table=posts  force the table name (model) / target table (migration)
 *   --plain        minimal controller without the CRUD stub
 *
 * The migration and seeder registries are updated automatically once a file
 * is created, so there is no need to edit `index.ts` by hand.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

const ROOT = process.env.HORRRA_ROOT ?? join(import.meta.dir, "..");
const MODELS_DIR = join(ROOT, "app", "Models");
const CONTROLLERS_DIR = join(ROOT, "app", "Http", "Controllers");
const MIGRATIONS_DIR = join(ROOT, "database", "migrations");
const SEEDERS_DIR = join(ROOT, "database", "seeders");

const KINDS = ["model", "controller", "migration", "seeder"] as const;
type Kind = (typeof KINDS)[number];

/* ------------------------------------------------------------------ naming */

const IRREGULAR: Record<string, string> = {
  person: "people",
  child: "children",
  man: "men",
  woman: "women",
  mouse: "mice",
  foot: "feet",
  tooth: "teeth",
  datum: "data",
  medium: "media",
  index: "indexes",
  status: "statuses",
};

function words(value: string): string[] {
  return value
    .replace(/\.(ts|js)$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

function pascalCase(value: string): string {
  return words(value)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

function camelCase(value: string): string {
  const pascal = pascalCase(value);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function snakeCase(value: string): string {
  return words(value).join("_");
}

function pluralizeWord(word: string): string {
  const irregular = IRREGULAR[word];
  if (irregular) return irregular;
  if (word.endsWith("s")) return word;
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

function pluralize(value: string): string {
  const parts = snakeCase(value).split("_").filter(Boolean);
  const last = parts.pop();
  if (!last) return snakeCase(value);
  return [...parts, pluralizeWord(last)].join("_");
}

function tableFor(name: string, explicit?: string): string {
  if (explicit) return snakeCase(explicit);
  return pluralize(name);
}

/* -------------------------------------------------------------------- I/O */

class MakeError extends Error {}

async function writeGenerated(file: string, content: string, force: boolean): Promise<void> {
  if (existsSync(file) && !force) {
    throw new MakeError(
      `${relative(ROOT, file)} already exists. Use --force to overwrite.`,
    );
  }

  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content, "utf8");
  console.log(`✓ ${relative(ROOT, file)}`);
}

function runScript(script: string): void {
  // The registry scripts are always taken from this Horrra repo, but the write
  // target follows HORRRA_ROOT (used by the generator tests in a temp directory).
  const result = Bun.spawnSync([process.execPath, "run", join(import.meta.dir, script)], {
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env, HORRRA_ROOT: ROOT },
  });

  if (result.exitCode !== 0) {
    throw new MakeError(`scripts/${script} failed (exit ${result.exitCode}).`);
  }
}

async function nextMigrationPrefix(): Promise<string> {
  const files = await readdir(MIGRATIONS_DIR).catch(() => [] as string[]);
  let highest = 0;

  for (const file of files) {
    const match = /^(\d+)_/.exec(file);
    if (match?.[1]) highest = Math.max(highest, Number(match[1]));
  }

  return String(highest + 1).padStart(4, "0");
}

/* ------------------------------------------------------------------- stubs */

function modelStub(className: string, table: string): string {
  return `import { BaseModel } from "@horrra/core/Models/BaseModel";
import type { Row } from "@horrra/core/Database/types";

// TODO: declare \`${className}Row\` and its columns in database/schema.ts, then
// use \`BaseModel<${className}Row>\` so the compiler checks the columns.
export interface ${className}Row extends Row {
  id: number;
  created_at: string;
  updated_at: string;
}

export class ${className}Model extends BaseModel<${className}Row> {
  readonly table = "${table}";
  /** Columns that may be mass assigned (like \`$fillable\` in Laravel). */
  readonly fillable: readonly (keyof ${className}Row & string)[] = [];
}

/** A single instance, used like \`${className}::\` in Laravel. */
export const ${className} = new ${className}Model();
`;
}

function controllerStub(className: string, variable: string, plain: boolean): string {
  const base = `import { Controller } from "./Controller";
import type { AppContext } from "../context";

export class ${className}Controller extends Controller {
  /** GET /${variable}s */
  index = async (c: AppContext) => {
    return c.json({ data: [] });
  };
}
`;

  if (plain) return base;

  return `import { Controller } from "./Controller";
import { HttpError } from "@horrra/core/Support/HttpError";
import { ${className}, type ${className}Row } from "../../Models/${className}";
import type { AppContext } from "../context";

export class ${className}Controller extends Controller {
  /** GET /${variable}s */
  index = async (c: AppContext) => {
    const page = Number(c.req.query("page") ?? 1);
    const perPage = Number(c.req.query("per_page") ?? 15);
    const result = await ${className}.paginate<${className}Row>(page, perPage);
    return c.json({ data: result.data, meta: { ...result, data: undefined } });
  };

  /** GET /${variable}s/:id */
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const row = await ${className}.find<${className}Row>(id);
    if (!row) throw HttpError.notFound("${className} with id " + id + " not found");
    return c.json({ data: row });
  };

  /** POST /${variable}s */
  store = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      throw HttpError.unprocessable("Invalid JSON body");
    }

    // TODO: validate the payload with zod before saving.
    const row = await ${className}.create<${className}Row>(payload as Record<string, unknown>);
    return c.json({ data: row }, 201);
  };

  /** DELETE /${variable}s/:id */
  destroy = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const deleted = await ${className}.delete(id);
    if (deleted === 0) throw HttpError.notFound("${className} with id " + id + " not found");
    return c.json({ data: { id, deleted } });
  };
}
`;
}

function seederStub(className: string, model: string): string {
  return `import { Seeder } from "./Seeder";
import { ${model} } from "../../app/Models/${model}";

export class ${className}Seeder extends Seeder {
  readonly name = "${className}Seeder";

  /** Idempotent: safe to run repeatedly. */
  async run(): Promise<void> {
    if ((await ${model}.count()) > 0) {
      console.log("· skip ${className}Seeder (data already exists)");
      return;
    }

    // TODO: fill in the initial data.
  }
}
`;
}

function migrationStub(name: string, body: string, downBody: string): string {
  return `import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "${name}",
  up: (schema) => {
${body}
  },
  down: (schema) => {
${downBody}
  },
};
`;
}

function columnStatement(column: string): string {
  if (/_id$/.test(column)) return `table.foreignId("${column}");`;
  if (/(_at|_on)$/.test(column)) return `table.datetime("${column}").nullable();`;
  if (/^(is|has|can|should|allow)_/.test(column)) return `table.boolean("${column}").default(false);`;
  if (/(_count|_total|_amount|_price|_qty|_quantity)$/.test(column)) {
    return `table.integer("${column}").default(0);`;
  }
  if (/(body|description|content|notes|bio|summary)$/.test(column)) return `table.text("${column}");`;
  return `table.string("${column}");`;
}

interface MigrationPlan {
  mode: "create" | "alter" | "drop";
  table: string;
  column?: string;
  body: string;
  downBody: string;
}

function planMigration(snake: string, explicitTable?: string): MigrationPlan {
  const column = (value: string) => `      ${columnStatement(value)}`;

  if (explicitTable) {
    const table = snakeCase(explicitTable);
    return {
      mode: "create",
      table,
      body: `    schema.create("${table}", (table) => {\n      table.id();\n${column("title")}\n      table.timestamps();\n    });`,
      downBody: `    schema.drop("${table}");`,
    };
  }

  const createMatch = /^create_(.+)$/.exec(snake);
  if (createMatch?.[1]) {
    const table = pluralize(createMatch[1]);
    return {
      mode: "create",
      table,
      body: `    schema.create("${table}", (table) => {\n      table.id();\n${column("title")}\n      table.timestamps();\n    });`,
      downBody: `    schema.drop("${table}");`,
    };
  }

  const addMatch = /^add_(.+)_to_(.+)$/.exec(snake);
  if (addMatch?.[1] && addMatch[2]) {
    const addedColumn = addMatch[1];
    const table = pluralize(addMatch[2]);
    return {
      mode: "alter",
      table,
      column: addedColumn,
      body: `    schema.table("${table}", (table) => {\n${column(addedColumn)}\n    });`,
      downBody: `    schema.table("${table}", (table) => {\n      table.dropColumn("${addedColumn}");\n    });`,
    };
  }

  const dropMatch = /^(?:drop|delete|remove)_(.+)$/.exec(snake);
  if (dropMatch?.[1]) {
    const table = pluralize(dropMatch[1]);
    return {
      mode: "drop",
      table,
      body: `    schema.drop("${table}");`,
      downBody: `    // TODO: recreate the "${table}" table if rollback is needed.`,
    };
  }

  const table = pluralize(snake);
  return {
    mode: "create",
    table,
    body: `    schema.create("${table}", (table) => {\n      table.id();\n      table.timestamps();\n    });`,
    downBody: `    schema.drop("${table}");`,
  };
}

/* -------------------------------------------------------------- generators */

async function makeModel(name: string, options: Options): Promise<void> {
  const className = pascalCase(name).replace(/Model$/, "");
  const table = tableFor(className, options.table);

  await writeGenerated(
    join(MODELS_DIR, `${className}.ts`),
    modelStub(className, table),
    options.force,
  );
  console.log(`  table: ${table}`);
}

async function makeController(name: string, options: Options): Promise<void> {
  const className = pascalCase(name).replace(/Controller$/, "");
  const file = join(CONTROLLERS_DIR, `${className}Controller.ts`);

  await writeGenerated(file, controllerStub(className, camelCase(className), options.plain), options.force);

  if (!options.plain && !existsSync(join(MODELS_DIR, `${className}.ts`))) {
    console.log(`  ! app/Models/${className}.ts does not exist yet, run: bun run make:model ${className}`);
  }
  console.log(`  register the route in routes/web.ts or routes/api.ts`);
}

async function makeMigration(name: string, options: Options): Promise<void> {
  const snake = snakeCase(name).replace(/^\d+_/, "");
  if (!snake) throw new MakeError("Invalid migration name.");

  const prefix = await nextMigrationPrefix();
  const migrationName = `${prefix}_${snake}`;
  const plan = planMigration(snake, options.table);
  const file = join(MIGRATIONS_DIR, `${migrationName}.ts`);

  await writeGenerated(file, migrationStub(migrationName, plan.body, plan.downBody), options.force);
  console.log(`  table: ${plan.table} (${plan.mode})`);

  runScript("build-migrations.ts");
  console.log(`  run: bun run migrate`);
}

async function makeSeeder(name: string, options: Options): Promise<void> {
  const className = pascalCase(name).replace(/Seeder$/, "") || "Database";
  const file = join(SEEDERS_DIR, `${className}Seeder.ts`);
  const modelName = options.table ? pascalCase(options.table) : className;

  await writeGenerated(file, seederStub(className, modelName), options.force);

  runScript("build-seeders.ts");
  console.log(`  run: bun run seed --class=${className}Seeder`);
}

/* -------------------------------------------------------------------- CLI */

interface Options {
  force: boolean;
  plain: boolean;
  table?: string;
}

function usage(): void {
  console.log(`
horrra make: generator file

Usage:
  bun run make:model Post                app/Models/Post.ts
  bun run make:controller Post           app/Http/Controllers/PostController.ts
  bun run make:migration create_posts    database/migrations/0004_create_posts.ts
  bun run make:seeder Post               database/seeders/PostSeeder.ts

Options:
  --force          overwrite an existing file
  --table=posts    force the table name (model) / target table (migration)
  --plain          minimal controller without the CRUD stub

Example migrations:
  create_posts           -> schema.create("posts", ...)
  add_status_to_posts    -> schema.table("posts", ...) + rollback dropColumn
  drop_posts             -> schema.drop("posts")
`);
}

function parseOptions(argv: string[]): Options {
  const tableArg = argv.find((arg) => arg.startsWith("--table="));

  return {
    force: argv.includes("--force"),
    plain: argv.includes("--plain"),
    table: tableArg?.slice("--table=".length),
  };
}

const argv = process.argv.slice(2);
const rawKind = argv[0];
const rawName = argv[1];

if (!rawKind || ["help", "--help", "-h"].includes(rawKind)) {
  usage();
  process.exit(0);
}

if (!KINDS.includes(rawKind as Kind)) {
  console.error(`Unknown generator: ${rawKind}`);
  usage();
  process.exit(1);
}

if (!rawName || rawName.startsWith("--")) {
  console.error("Name is required. Example: bun run make:model Post");
  process.exit(1);
}

const kind = rawKind as Kind;
const options = parseOptions(argv.slice(2));

try {
  if (kind === "model") await makeModel(rawName, options);
  if (kind === "controller") await makeController(rawName, options);
  if (kind === "migration") await makeMigration(rawName, options);
  if (kind === "seeder") await makeSeeder(rawName, options);
} catch (error) {
  if (error instanceof MakeError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}
