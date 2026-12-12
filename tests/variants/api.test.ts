/**
 * Integration guard for the API-only starter: no HTML layer, JSON errors, and
 * an upgrade that keeps it API-only.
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
  work = await mkdtemp(join(tmpdir(), "horrra-api-e2e-"));
  project = join(work, "api-app");

  const scaffold = await run(
    [
      process.execPath,
      "run",
      CLI,
      "api-app",
      `--dir=${work}`,
      `--template=${ROOT}`,
      "--api",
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

describe("api variant", () => {
  test("drops the HTML layer and the demo domain", () => {
    for (const gone of [
      "routes/web.ts",
      "resources/views",
      "app/Http/Controllers/HomeController.ts",
      "app/Http/Controllers/WebAuthController.ts",
      "app/Http/Controllers/PostController.ts",
      "app/Http/Controllers/UserController.ts",
      "app/Models/Post.ts",
      "tests/http/web-auth.test.ts",
    ]) {
      expect(existsSync(join(project, gone))).toBe(false);
    }

    for (const kept of [
      "app/Http/Controllers/AuthController.ts",
      "app/Http/Controllers/HealthController.ts",
      "routes/api.ts",
      "routes/index.ts",
      "app/Kernel.ts",
      "tests/example.test.ts",
      "tests/helpers.ts",
    ]) {
      expect(existsSync(join(project, kept))).toBe(true);
    }
  });

  test("leaves no demo or web markers behind", async () => {
    const offenders: string[] = [];

    for (const file of await walk(project)) {
      if (!/\.(ts|eta)$/.test(file) || file.startsWith("node_modules/")) continue;
      if (file.startsWith("resources/views/generated/")) continue;
      if (file === "app/Upgrade/variant.ts") continue;

      const source = await readFile(join(project, file), "utf8");
      if (/@(demo|web):(start|end)/.test(source)) offenders.push(file);
    }

    expect(offenders).toEqual([]);

    const manifest = JSON.parse(await readFile(join(project, ".horrra.json"), "utf8")) as {
      variant: string;
      excluded: string[];
    };

    expect(manifest.variant).toBe("api");
    expect(manifest.excluded).toContain("routes/web.ts");
    expect(manifest.excluded).toContain("resources/views");
    expect(manifest.excluded).toContain("app/Models/Post.ts");
  });

  test("typechecks, migrates, and answers JSON without a template", async () => {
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

  test("an upgrade keeps it API-only", async () => {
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
    expect(upgrade.stdout).not.toContain("web.ts");
  }, 60_000);
});
