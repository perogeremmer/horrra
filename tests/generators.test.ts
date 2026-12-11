import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const MAKE = join(ROOT, "scripts", "make.ts");

let project: string;

/** Scaffold minimal supaya generator bisa menulis registry migration/seeder. */
async function scaffold(dir: string): Promise<void> {
  await mkdir(join(dir, "app", "Models"), { recursive: true });
  await mkdir(join(dir, "app", "Http", "Controllers"), { recursive: true });
  await mkdir(join(dir, "database", "migrations"), { recursive: true });
  await mkdir(join(dir, "database", "seeders"), { recursive: true });

  await writeFile(
    join(dir, "database", "seeders", "Seeder.ts"),
    "export abstract class Seeder {\n  abstract readonly name: string;\n  abstract run(): Promise<void>;\n}\n",
    "utf8",
  );
  await writeFile(
    join(dir, "database", "seeders", "UserSeeder.ts"),
    'import { Seeder } from "./Seeder";\n\nexport class UserSeeder extends Seeder {\n  readonly name = "UserSeeder";\n  async run(): Promise<void> {}\n}\n',
    "utf8",
  );
  await writeFile(
    join(dir, "database", "migrations", "0001_create_users.ts"),
    'import type { Migration } from "../../app/Database/Migrator";\n\nexport const migration: Migration = { name: "0001_create_users", up: [] };\n',
    "utf8",
  );
}

async function make(args: string[]) {
  const proc = Bun.spawn([process.execPath, MAKE, ...args], {
    cwd: project,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, HORRRA_ROOT: project },
  });

  const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
  const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);
  const code = await proc.exited;

  return { stdout, stderr, code };
}

function read(path: string) {
  return readFile(join(project, path), "utf8");
}

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "horrra-make-"));
  await scaffold(project);
});

afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

describe("make:model", () => {
  test("membuat model dengan tabel plural", async () => {
    const { stdout, code } = await make(["model", "Post"]);

    expect(code).toBe(0);
    expect(stdout).toContain("app/Models/Post.ts");

    const source = await read("app/Models/Post.ts");
    expect(source).toContain("export class PostModel extends BaseModel");
    expect(source).toContain('readonly table = "posts"');
    expect(source).toContain("export const Post = new PostModel();");
  });

  test("pluralisasi bentuk tidak beraturan + --table", async () => {
    await make(["model", "Category"]);
    expect(await read("app/Models/Category.ts")).toContain('readonly table = "categories"');

    await make(["model", "Person"]);
    expect(await read("app/Models/Person.ts")).toContain('readonly table = "people"');

    await make(["model", "ActivityLog", "--table=activity_logs_v2"]);
    expect(await read("app/Models/ActivityLog.ts")).toContain('readonly table = "activity_logs_v2"');
  });

  test("menolak menimpa tanpa --force", async () => {
    await make(["model", "Post"]);
    const { code, stderr } = await make(["model", "Post"]);

    expect(code).toBe(1);
    expect(stderr).toContain("sudah ada");
    expect(stderr).toContain("--force");
  });

  test("--force menimpa file", async () => {
    await make(["model", "Post"]);
    await writeFile(join(project, "app/Models/Post.ts"), "// stale", "utf8");

    const { code } = await make(["model", "Post", "--force"]);

    expect(code).toBe(0);
    expect(await read("app/Models/Post.ts")).toContain("class PostModel");
  });
});

describe("make:controller", () => {
  test("membuat controller CRUD", async () => {
    const { stdout, code } = await make(["controller", "Post"]);

    expect(code).toBe(0);
    expect(stdout).toContain("app/Http/Controllers/PostController.ts");
    // model belum ada -> generator memberi petunjuk
    expect(stdout).toContain("make:model Post");

    const source = await read("app/Http/Controllers/PostController.ts");
    expect(source).toContain("export class PostController extends Controller");
    expect(source).toContain("await Post.paginate<PostRow>");
    expect(source).toContain("HttpError.notFound");
  });

  test("--plain tanpa stub CRUD", async () => {
    await make(["controller", "Invoice", "--plain"]);

    const source = await read("app/Http/Controllers/InvoiceController.ts");
    expect(source).toContain("export class InvoiceController extends Controller");
    expect(source).not.toContain("paginate");
  });
});

describe("make:migration", () => {
  test("nomor urut otomatis dan registry diperbarui", async () => {
    const { stdout, code } = await make(["migration", "create_posts"]);

    expect(code).toBe(0);
    expect(stdout).toContain("database/migrations/0002_create_posts.ts");

    const source = await read("database/migrations/0002_create_posts.ts");
    expect(source).toContain('name: "0002_create_posts"');
    expect(source).toContain('schema.create("posts"');

    const registry = await read("database/migrations/index.ts");
    expect(registry).toContain("0002_create_posts");
  });

  test("add_*_to_* menghasilkan ALTER + rollback dropColumn", async () => {
    await make(["migration", "add_status_to_posts"]);

    const source = await read("database/migrations/0002_add_status_to_posts.ts");
    expect(source).toContain('schema.table("posts"');
    expect(source).toContain('table.string("status");');
    expect(source).toContain('table.dropColumn("status")');
  });

  test("drop_* menghasilkan schema.drop", async () => {
    await make(["migration", "drop_posts"]);

    const source = await read("database/migrations/0002_drop_posts.ts");
    expect(source).toContain('schema.drop("posts")');
  });

  test("nama dengan angka awal tidak menduplikasi prefix", async () => {
    await make(["migration", "0002_create_tags"]);

    expect(existsSync(join(project, "database/migrations/0002_create_tags.ts"))).toBe(true);
  });
});

describe("make:seeder", () => {
  test("membuat seeder dan mendaftarkannya di registry", async () => {
    const { stdout, code } = await make(["seeder", "Post"]);

    expect(code).toBe(0);
    expect(stdout).toContain("database/seeders/PostSeeder.ts");

    const source = await read("database/seeders/PostSeeder.ts");
    expect(source).toContain("export class PostSeeder extends Seeder");
    expect(source).toContain("Idempotent");

    const registry = await read("database/seeders/index.ts");
    expect(registry).toContain('import { PostSeeder } from "./PostSeeder";');
    expect(registry).toContain("PostSeeder: new PostSeeder(),");
    expect(registry).toContain('import { UserSeeder } from "./UserSeeder";');
  });
});

describe("make (usage)", () => {
  test("kind tidak dikenal", async () => {
    const { code, stderr } = await make(["job", "Foo"]);

    expect(code).toBe(1);
    expect(stderr).toContain("Unknown generator: job");
  });

  test("nama wajib", async () => {
    const { code, stderr } = await make(["model"]);

    expect(code).toBe(1);
    expect(stderr).toContain("Nama wajib diisi");
  });
});
