/**
 * Integration guard for the minimal starter.
 *
 * It scaffolds a real project from this checkout, then proves the pruned tree
 * typechecks, migrates, and stays pruned on the next `horrra upgrade`.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..", "..");
const CLI = join(ROOT, "packages/create-horrra/index.ts");

let work: string;
let project: string;

async function run(command: string[], cwd: string) {
  const child = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe" });
  const stdout = await Bun.readableStreamToText(child.stdout as ReadableStream<Uint8Array>);
  const stderr = await Bun.readableStreamToText(child.stderr as ReadableStream<Uint8Array>);

  return { code: await child.exited, stdout, stderr };
}

async function walk(dir: string, prefix = ""): Promise<string[]> {
  const found: string[] = [];

  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await walk(dir, relative)));
    else if (entry.isFile()) found.push(relative);
  }

  return found;
}

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), "horrra-minimal-e2e-"));
  project = join(work, "mini");

  const scaffold = await run(
    [
      process.execPath,
      "run",
      CLI,
      "mini",
      `--dir=${work}`,
      `--template=${ROOT}`,
      "--minimal",
      "--no-install",
      "--no-git",
    ],
    ROOT,
  );

  if (scaffold.code !== 0) throw new Error(`scaffold failed: ${scaffold.stderr}`);
});

afterAll(async () => {
  if (work) await rm(work, { recursive: true, force: true });
});

describe("minimal variant", () => {
  test("removes the demo domain and keeps the framework", () => {
    for (const gone of [
      "app/Models/Post.ts",
      "app/Models/Upload.ts",
      "app/Http/Controllers/PostController.ts",
      "app/Http/Controllers/UserController.ts",
      "app/Http/Controllers/JobController.ts",
      "app/Notifications/WelcomeNotification.ts",
      "database/seeders/PostSeeder.ts",
      "database/migrations/0002_create_posts.ts",
      "database/migrations/0003_create_activity_logs.ts",
      "database/migrations/0006_create_uploads.ts",
      "resources/views/users",
      "tests/http/web-auth.test.ts",
    ]) {
      expect(existsSync(join(project, gone))).toBe(false);
    }

    for (const kept of [
      "app/Models/User.ts",
      "app/Http/Controllers/AuthController.ts",
      "app/Http/Controllers/WebAuthController.ts",
      "app/Http/Controllers/HomeController.ts",
      "app/Kernel.ts",
      "database/schema.ts",
      "resources/views/auth/login.eta",
      "tests/example.test.ts",
      "tests/helpers.ts",
    ]) {
      expect(existsSync(join(project, kept))).toBe(true);
    }
  });

  test("leaves no demo markers behind and records the exclusion", async () => {
    const offenders: string[] = [];

    for (const file of await walk(project)) {
      if (!/\.(ts|eta)$/.test(file) || file.startsWith("node_modules/")) continue;
      // Compiled views keep the marker text until the bundle is rebuilt, and
      // the upgrade tool matches on the marker pattern.
      if (file.startsWith("resources/views/generated/")) continue;
      if (file === "app/Upgrade/variant.ts") continue;
      if ((await readFile(join(project, file), "utf8")).includes("@demo:")) offenders.push(file);
    }

    expect(offenders).toEqual([]);

    const manifest = JSON.parse(await readFile(join(project, ".horrra.json"), "utf8")) as {
      variant: string;
      excluded: string[];
      files: Record<string, string>;
    };

    expect(manifest.variant).toBe("minimal");
    expect(manifest.excluded).toContain("app/Models/Post.ts");
    expect(manifest.excluded).toContain("resources/views/users");
    expect(manifest.files["app/Models/Post.ts"]).toBeUndefined();
  });

  test("the pruned project typechecks, migrates, and matches its schema", async () => {
    // Bun's install cache is shared with the other tests' processes, so a lock
    // hiccup gets one retry instead of failing the suite.
    let installCode = 1;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      installCode = (await run([process.execPath, "install"], project)).code;
      if (installCode === 0) break;
    }
    expect(installCode).toBe(0);

    const typecheck = await run([process.execPath, "run", "typecheck"], project);
    expect(typecheck.stdout).not.toContain("error TS");
    expect(typecheck.code).toBe(0);

    const migrate = await run([process.execPath, "run", "migrate"], project);
    expect(migrate.code).toBe(0);

    const schema = await run([process.execPath, "run", "schema:check"], project);
    expect(schema.code).toBe(0);
  }, 120_000);

  test("an upgrade against the full template does not bring the demo back", async () => {
    const upgrade = await run(
      [
        process.execPath,
        "run",
        join(ROOT, "scripts/upgrade.ts"),
        `--project=${project}`,
        `--to=${ROOT}`,
      ],
      ROOT,
    );

    expect(upgrade.code).toBe(0);
    expect(upgrade.stdout).toContain("Already up to date");
    expect(upgrade.stdout).not.toContain("PostController");
  }, 60_000);
});
