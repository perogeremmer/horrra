import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { hashFile, snapshot, pendingConflicts } from "../../app/Upgrade/files";
import { buildManifest, readManifest, writeManifest } from "../../app/Upgrade/manifest";
import { planUpgrade } from "../../app/Upgrade/plan";
import { applyPlan } from "../../app/Upgrade/apply";

const ROOT = resolve(import.meta.dir, "..", "..");
const work: string[] = [];

afterEach(async () => {
  for (const dir of work.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "horrra-upgrade-test-"));
  work.push(dir);
  return dir;
}

async function writeTree(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
  }
}

async function read(root: string, path: string): Promise<string> {
  return readFile(join(root, path), "utf8");
}

const PACKAGE = (extra: Record<string, unknown> = {}): string =>
  `${JSON.stringify(
    {
      name: "horrra",
      version: "0.6.0",
      scripts: { dev: "bun run dev", build: "bun run build" },
      dependencies: { hono: "^4.6.0", eta: "^3.5.0" },
      devDependencies: { typescript: "^5.6.0" },
      ...extra,
    },
    null,
    2,
  )}\n`;

/** A baseline template plus a project scaffolded from it. */
async function scenario(projectFiles: Record<string, string> = {}) {
  const base = await makeDir();
  await writeTree(base, {
    "package.json": PACKAGE(),
    "app/Kernel.ts": "export const kernel = 1;\n",
    "app/Support/encoding.ts": "export const encoding = 1;\n",
    "resources/views/home.eta": "<h1>Home</h1>\n",
    "resources/views/old.eta": "<p>old</p>\n",
    ".env.example": "APP_KEY=\nSESSION_TTL=7200\n",
    "README.md": "# Horrra\n",
    ...projectFiles,
  });

  const project = await makeDir();
  await writeTree(project, { "package.json": PACKAGE({ name: "demo", private: true }) });
  // Mirror the baseline into the project, like the scaffolder does.
  for (const [path, content] of Object.entries({
    "app/Kernel.ts": "export const kernel = 1;\n",
    "app/Support/encoding.ts": "export const encoding = 1;\n",
    "resources/views/home.eta": "<h1>Home</h1>\n",
    "resources/views/old.eta": "<p>old</p>\n",
    ".env.example": "APP_KEY=\nSESSION_TTL=7200\n",
    "README.md": "# Horrra\n",
  })) {
    await writeTree(project, { [path]: content });
  }

  await writeManifest(project, await buildManifest(project, { version: "0.6.0" }));

  return { base, project };
}

async function makeTarget(changes: Record<string, string | null>, packageExtra: Record<string, unknown> = {}) {
  const dir = await makeDir();
  await writeTree(dir, {
    "package.json": PACKAGE(packageExtra),
    "app/Kernel.ts": "export const kernel = 1;\n",
    "app/Support/encoding.ts": "export const encoding = 1;\n",
    "resources/views/home.eta": "<h1>Home</h1>\n",
    "resources/views/old.eta": "<p>old</p>\n",
    ".env.example": "APP_KEY=\nSESSION_TTL=7200\n",
    "README.md": "# Horrra\n",
  });

  for (const [path, content] of Object.entries(changes)) {
    if (content === null) await rm(join(dir, path), { force: true });
    else await writeTree(dir, { [path]: content });
  }

  return dir;
}

describe("planUpgrade", () => {
  test("updates only what the user did not touch", async () => {
    const { project } = await scenario();
    const target = await makeTarget({
      "app/Kernel.ts": "export const kernel = 2;\n",
      "resources/views/home.eta": "<h1>Home v2</h1>\n",
    });

    // A local edit on a file the template also changed.
    await writeTree(project, { "resources/views/home.eta": "<h1>Mine</h1>\n" });

    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: (await readManifest(project))!.files,
      baselinePackage: (await readManifest(project))!.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    expect(plan.actions).toContainEqual({ kind: "update", path: "app/Kernel.ts" });
    expect(plan.actions).toContainEqual({
      kind: "conflict",
      path: "resources/views/home.eta",
      reason: "modified locally and upstream",
    });
    expect(plan.conflicts).toEqual(["resources/views/home.eta"]);
  });

  test("keeps local edits the template did not touch", async () => {
    const { project } = await scenario();
    const target = await makeTarget({});

    await writeTree(project, { "app/Support/encoding.ts": "export const encoding = 99;\n" });

    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: (await readManifest(project))!.files,
      baselinePackage: (await readManifest(project))!.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    expect(plan.actions).toContainEqual({ kind: "keep", path: "app/Support/encoding.ts" });
    expect(plan.summary.update).toBe(0);
  });

  test("adds files, reports removals, and refuses to resurrect a locally deleted file", async () => {
    const { project } = await scenario();
    const target = await makeTarget({
      "app/Upgrade/new.ts": "export const added = true;\n",
      "resources/views/old.eta": null,
      "app/Kernel.ts": "export const kernel = 3;\n",
    });

    // The user already deleted Kernel.ts themselves.
    await rm(join(project, "app/Kernel.ts"));

    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: (await readManifest(project))!.files,
      baselinePackage: (await readManifest(project))!.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    expect(plan.actions).toContainEqual({ kind: "add", path: "app/Upgrade/new.ts" });
    expect(plan.actions).toContainEqual({ kind: "remove", path: "resources/views/old.eta" });
    expect(plan.actions).toContainEqual({
      kind: "keep",
      path: "app/Kernel.ts",
      reason: "deleted locally",
    });
  });

  test("merges package.json without clobbering a user override", async () => {
    const { project } = await scenario();
    const target = await makeTarget(
      {},
      {
        scripts: { dev: "bun run dev --watch", build: "bun run build", upgrade: "bun run scripts/upgrade.ts" },
        dependencies: { hono: "^4.9.0", eta: "^3.5.0", zod: "^3.23.8" },
      },
    );

    // The user bumped hono themselves and added a dependency of their own.
    const local = JSON.parse(await read(project, "package.json")) as {
      dependencies: Record<string, string>;
    };
    local.dependencies.hono = "^4.8.1";
    local.dependencies.lodash = "^4.17.21";
    await writeTree(project, { "package.json": `${JSON.stringify(local, null, 2)}\n` });

    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: (await readManifest(project))!.files,
      baselinePackage: (await readManifest(project))!.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    const merged = plan.mergedPackage as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
    };

    expect(merged.scripts.upgrade).toBe("bun run scripts/upgrade.ts");
    expect(merged.scripts.dev).toBe("bun run dev --watch");
    expect(merged.dependencies.zod).toBe("^3.23.8");
    expect(merged.dependencies.hono).toBe("^4.8.1");
    expect(merged.dependencies.lodash).toBe("^4.17.21");
    expect(plan.packageChanges).toContain("kept local dependencies.hono ^4.8.1 (template has ^4.9.0)");
  });

  test("reports new env keys, including the ones missing from .env", async () => {
    const { project } = await scenario();
    await writeTree(project, { ".env": "APP_KEY=k\nSESSION_TTL=7200\n" });

    const target = await makeTarget({
      ".env.example": "APP_KEY=\nSESSION_TTL=7200\nSESSION_LOTTERY=2/100\nREMEMBER_TTL=2592000\n",
    });

    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: (await readManifest(project))!.files,
      baselinePackage: (await readManifest(project))!.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    expect(plan.env.addedKeys).toEqual(["SESSION_LOTTERY", "REMEMBER_TTL"]);
    expect(plan.env.missingInEnvFile).toEqual(["SESSION_LOTTERY", "REMEMBER_TTL"]);
  });

  test("ignores baseline entries the tracker no longer covers", async () => {
    const { project } = await scenario();

    // An older manifest could list files a published tarball cannot ship.
    await writeTree(project, { ".gitignore": "node_modules/\n" });
    const manifest = (await readManifest(project))!;
    manifest.files[".gitignore"] = await hashFile(join(project, ".gitignore"));
    await writeManifest(project, manifest);

    const target = await makeTarget({});
    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: manifest.files,
      baselinePackage: manifest.package,
      fromVersion: "0.8.0",
      toVersion: "0.8.1",
    });

    expect(plan.actions.map((action) => action.path)).not.toContain(".gitignore");
    expect(plan.summary.remove).toBe(0);
    expect(plan.summary.update).toBe(0);
  });
});

describe("applyPlan", () => {
  test("writes updates, removes dropped files, and parks conflicts in .new", async () => {
    const { project } = await scenario();
    const target = await makeTarget({
      "app/Kernel.ts": "export const kernel = 9;\n",
      "resources/views/home.eta": "<h1>Upstream</h1>\n",
      "resources/views/old.eta": null,
    });
    await writeTree(project, { "resources/views/home.eta": "<h1>Mine</h1>\n" });

    const manifest = (await readManifest(project))!;
    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: manifest.files,
      baselinePackage: manifest.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    const result = await applyPlan({ localDir: project, targetDir: target, plan });

    expect(await read(project, "app/Kernel.ts")).toBe("export const kernel = 9;\n");
    expect(await read(project, "resources/views/home.eta")).toBe("<h1>Mine</h1>\n");
    expect(await read(project, "resources/views/home.eta.new")).toBe("<h1>Upstream</h1>\n");
    expect(existsSync(join(project, "resources/views/old.eta"))).toBe(false);
    expect(result.conflicts).toEqual(["resources/views/home.eta"]);
    expect(result.removed).toEqual(["resources/views/old.eta"]);
    expect(await pendingConflicts(project)).toEqual(["resources/views/home.eta"]);
  });

  test("--force overwrites the conflict and keeps a backup", async () => {
    const { project } = await scenario();
    const target = await makeTarget({ "app/Kernel.ts": "export const kernel = 9;\n" });
    await writeTree(project, { "app/Kernel.ts": "export const kernel = 'mine';\n" });

    const manifest = (await readManifest(project))!;
    const plan = await planUpgrade({
      localDir: project,
      targetDir: target,
      baseline: manifest.files,
      baselinePackage: manifest.package,
      fromVersion: "0.6.0",
      toVersion: "0.7.0",
    });

    const result = await applyPlan({ localDir: project, targetDir: target, plan, force: true });

    expect(await read(project, "app/Kernel.ts")).toBe("export const kernel = 9;\n");
    expect(await read(project, "app/Kernel.ts.bak")).toBe("export const kernel = 'mine';\n");
    expect(result.backups).toEqual(["app/Kernel.ts.bak"]);
    expect(existsSync(join(project, "app/Kernel.ts.new"))).toBe(false);
  });
});

describe("horrra upgrade CLI", () => {
  async function run(args: string[], cwd = ROOT) {
    const child = Bun.spawn([process.execPath, "run", join(ROOT, "scripts/upgrade.ts"), ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });

    const stdout = await Bun.readableStreamToText(child.stdout as ReadableStream<Uint8Array>);
    const stderr = await Bun.readableStreamToText(child.stderr as ReadableStream<Uint8Array>);

    return { code: await child.exited, stdout, stderr };
  }

  test("dry run reports the diff and writes nothing", async () => {
    const { project } = await scenario();
    const target = await makeTarget({ "app/Kernel.ts": "export const kernel = 5;\n" });

    const result = await run(["upgrade", `--project=${project}`, `--to=${target}`]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Horrra upgrade 0.6.0 -> 0.6.0 (dry run)");
    expect(result.stdout).toContain("app/Kernel.ts");
    expect(result.stdout).toContain("Nothing was written");
    expect(await read(project, "app/Kernel.ts")).toBe("export const kernel = 1;\n");
  });

  test("--apply writes the files and refreshes the manifest", async () => {
    const { project } = await scenario();
    const target = await makeTarget({ "app/Kernel.ts": "export const kernel = 5;\n" });

    // The target announces itself as 0.7.0.
    const pkg = JSON.parse(await read(target, "package.json")) as Record<string, unknown>;
    pkg.version = "0.7.0";
    await writeTree(target, { "package.json": `${JSON.stringify(pkg, null, 2)}\n` });

    const applied = await run(["upgrade", `--project=${project}`, `--to=${target}`, "--apply"]);
    expect(applied.code).toBe(0);
    expect(await read(project, "app/Kernel.ts")).toBe("export const kernel = 5;\n");

    const manifest = (await readManifest(project))!;
    expect(manifest.version).toBe("0.7.0");
    expect(manifest.upgradedAt).toBeDefined();
    expect(manifest.files["app/Kernel.ts"]).toBe((await snapshot(target))["app/Kernel.ts"]);

    // A second run has nothing left to do.
    const again = await run(["upgrade", `--project=${project}`, `--to=${target}`]);
    expect(again.stdout).toContain("Already up to date");
  });

  test("a project without .horrra.json needs --from", async () => {
    const { base, project } = await scenario();
    await rm(join(project, ".horrra.json"));

    const missing = await run(["upgrade", `--project=${project}`, `--to=${base}`]);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain("No .horrra.json");

    const withFrom = await run(["upgrade", `--project=${project}`, `--to=${base}`, `--from=${base}`]);
    expect(withFrom.code).toBe(0);
    expect(withFrom.stdout).toContain("Horrra upgrade 0.6.0 -> 0.6.0");
  });

  test("refuses a directory that is not a Horrra project", async () => {
    const empty = await makeDir();
    const result = await run(["upgrade", `--project=${empty}`, "--to=latest"]);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Not a Horrra project");
  });
});
