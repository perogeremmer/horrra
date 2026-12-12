import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isNpmSpec,
  parseArgs,
  resolveTemplate,
  ScaffoldError,
  versionFromSpec,
} from "./scaffold";

const ROOT = join(import.meta.dir, "..", "..");
const CLI = join(import.meta.dir, "index.ts");

let workdir: string;
let template: string;
let output: string;

async function writeTemplate(dir: string): Promise<void> {
  const write = async (path: string, content = "// stub\n") => {
    const full = join(dir, path);
    await mkdir(join(full, ".."), { recursive: true });
    await writeFile(full, content, "utf8");
  };

  await write(
    "package.json",
    `${JSON.stringify(
      {
        name: "horrra",
        version: "0.5.0",
        description: "Hono starter",
        license: "MIT",
        homepage: "https://github.com/perogeremmer/horrra",
        repository: { type: "git", url: "git+https://github.com/perogeremmer/horrra.git" },
        bugs: { url: "https://github.com/perogeremmer/horrra/issues" },
        keywords: ["hono"],
        author: "perogeremmer",
        type: "module",
        scripts: { dev: "bun --watch src/server.ts", build: "bun run build:views" },
        dependencies: { "@horrra/core": "^0.1.0", hono: "^4.6.0" },
        bin: { horrra: "./bin/horrra.ts" },
      },
      null,
      2,
    )}\n`,
  );
  await write("app/Kernel.ts", "export function createApp() {}\n");
  await write("app/Models/User.ts");
  await write("bin/horrra.ts", "#!/usr/bin/env bun\n");
  await write("database/migrations/0001_create_users.ts");
  await write("src/server.ts");
  await write(".env.example", "PORT=3000\nAPP_NAME=\"Horrra\"\n");
  await write(".github/workflows/ci.yml", "name: CI\n");
  await write(".github/workflows/release.yml", "name: Release\n");

  // must be skipped
  await write(".env", "SECRET=template-only\n");
  await write(".dev.vars", "SECRET=x\n");
  await write("node_modules/hono/index.js");
  await write(".git/config");
  await write("storage/database.sqlite", "sqlite-bytes");
  await write("dist/bundle.js");
}

async function runCli(args: string[], env: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, CLI, ...args], {
    cwd: output,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, HORRRA_TEMPLATE: "", ...env },
  });

  const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
  const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

  return { stdout, stderr, code: await proc.exited };
}

beforeEach(async () => {
  workdir = await mkdtemp(join(tmpdir(), "create-horrra-test-"));
  template = join(workdir, "template");
  output = join(workdir, "out");

  await writeTemplate(template);
  await mkdir(output, { recursive: true });
});

afterEach(async () => {
  await rm(workdir, { recursive: true, force: true });
});

describe("published package layout", () => {
  test("the files field ships every local import", async () => {
    const dir = import.meta.dir;
    const manifest = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
      files: string[];
    };

    const shipped = new Set(manifest.files);
    const missing: string[] = [];

    for (const entry of manifest.files.filter((name) => name.endsWith(".ts"))) {
      const source = await readFile(join(dir, entry), "utf8");
      for (const match of source.matchAll(/from "\.\/([A-Za-z0-9_.-]+)"/g)) {
        const target = `${match[1]}.ts`;
        if (!shipped.has(target) && !shipped.has(match[1] ?? "")) missing.push(target);
      }
    }

    // A published package that imports a file it does not ship crashes at runtime.
    expect(missing).toEqual([]);
    expect(shipped.has("provenance.ts")).toBe(true);
  });
});

describe("create-horrra CLI", () => {
  test("scaffolds a project from a local template", async () => {
    const { stdout, code } = await runCli([
      "demo",
      `--template=${template}`,
      `--dir=${output}`,
      "--no-install",
      "--no-git",
    ]);

    expect(code).toBe(0);
    expect(stdout).toContain("creating");

    const target = join(output, "demo");
    expect(existsSync(join(target, "app", "Kernel.ts"))).toBe(true);
    expect(existsSync(join(target, "bin", "horrra.ts"))).toBe(true);
    expect(existsSync(join(target, ".env.example"))).toBe(true);
    expect(existsSync(join(target, ".github", "workflows", "ci.yml"))).toBe(true);

    const manifest = JSON.parse(await readFile(join(target, "package.json"), "utf8")) as Record<string, unknown>;
    expect(manifest.name).toBe("demo");
    expect(manifest.version).toBe("0.1.0");
    expect(manifest.private).toBe(true);
    expect(manifest.description).toContain("demo");
    expect(manifest.homepage).toBeUndefined();
    expect(manifest.repository).toBeUndefined();
    expect(manifest.bugs).toBeUndefined();
    expect(manifest.keywords).toBeUndefined();

    expect(await readFile(join(target, ".env"), "utf8")).toContain('APP_NAME="Horrra"');
    expect(await readFile(join(target, ".gitignore"), "utf8")).toContain("node_modules/");
  });

  test("records provenance in .horrra.json for horrra upgrade", async () => {
    await runCli(["demo", `--template=${template}`, `--dir=${output}`, "--no-install", "--no-git"]);

    const target = join(output, "demo");
    const manifest = JSON.parse(await readFile(join(target, ".horrra.json"), "utf8")) as {
      template: string;
      version: string;
      source: string;
      files: Record<string, string>;
      package: { scripts: Record<string, string> };
    };

    expect(manifest.template).toBe("horrra");
    expect(manifest.version).toBe("0.5.0");
    expect(manifest.source).toBe(template);
    expect(Object.keys(manifest.files)).toContain("app/Kernel.ts");
    expect(manifest.files["app/Kernel.ts"]).toMatch(/^[0-9a-f]{64}$/);
    // Local state, env files, and the generated .gitignore are never tracked.
    expect(Object.keys(manifest.files)).not.toContain(".env");
    expect(Object.keys(manifest.files)).not.toContain(".gitignore");
    expect(Object.keys(manifest.files)).not.toContain(".dev.vars");
    expect(manifest.package.scripts.dev).toBeDefined();
  });

  test("links a local checkout framework instead of waiting for a publish", async () => {
    // A Horrra checkout carries packages/core next to the template files.
    const core = join(template, "packages", "core");
    await mkdir(join(core, "app", "Support"), { recursive: true });
    await writeFile(join(core, "package.json"), JSON.stringify({ name: "@horrra/core" }), "utf8");
    await writeFile(join(core, "app", "Support", "encoding.ts"), "export const token = 1;\n", "utf8");

    await runCli(["demo", `--template=${template}`, `--dir=${output}`, "--no-install", "--no-git"]);

    const target = join(output, "demo");
    expect(existsSync(join(target, "packages", "core", "app", "Support", "encoding.ts"))).toBe(true);
    expect(existsSync(join(target, "packages", "create-horrra"))).toBe(false);

    const manifest = JSON.parse(await readFile(join(target, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      workspaces?: string[];
    };
    expect(manifest.dependencies["@horrra/core"]).toBe("file:./packages/core");
    expect(manifest.workspaces).toBeUndefined();
  });

  test("keeps the semver range when the template has no local framework", async () => {
    await runCli(["demo", `--template=${template}`, `--dir=${output}`, "--no-install", "--no-git"]);

    const manifest = JSON.parse(
      await readFile(join(output, "demo", "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };

    expect(manifest.dependencies["@horrra/core"]).toBe("^0.1.0");
  });

  test("skips build output, local state, and the release workflow", async () => {
    await runCli(["demo", `--template=${template}`, `--dir=${output}`, "--no-install", "--no-git"]);

    const target = join(output, "demo");
    expect(existsSync(join(target, "node_modules"))).toBe(false);
    expect(existsSync(join(target, ".git"))).toBe(false);
    expect(existsSync(join(target, "storage", "database.sqlite"))).toBe(false);
    expect(existsSync(join(target, "dist"))).toBe(false);
    expect(existsSync(join(target, ".dev.vars"))).toBe(false);
    expect(existsSync(join(target, ".github", "workflows", "release.yml"))).toBe(false);
  });

  test("refuses a non-empty target unless --force is passed", async () => {
    await mkdir(join(output, "demo"), { recursive: true });
    await writeFile(join(output, "demo", "notes.txt"), "x", "utf8");

    const refused = await runCli([
      "demo",
      `--template=${template}`,
      `--dir=${output}`,
      "--no-install",
      "--no-git",
    ]);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain("is not empty");
    expect(refused.stderr).toContain("--force");

    const forced = await runCli([
      "demo",
      `--template=${template}`,
      `--dir=${output}`,
      "--no-install",
      "--no-git",
      "--force",
    ]);
    expect(forced.code).toBe(0);
    expect(existsSync(join(output, "demo", "app", "Kernel.ts"))).toBe(true);
    expect(existsSync(join(output, "demo", "notes.txt"))).toBe(true);
  });

  test("rejects an invalid project name", async () => {
    const { code, stderr } = await runCli([
      "bad/name",
      `--template=${template}`,
      `--dir=${output}`,
      "--no-install",
    ]);

    expect(code).toBe(1);
    expect(stderr).toContain("is invalid");
  });

  test("rejects a template without app/Kernel.ts", async () => {
    const notTemplate = join(workdir, "not-a-template");
    await mkdir(notTemplate, { recursive: true });
    await writeFile(join(notTemplate, "package.json"), '{"name":"other"}', "utf8");

    const { code, stderr } = await runCli([
      "demo",
      `--template=${notTemplate}`,
      `--dir=${output}`,
      "--no-install",
    ]);

    expect(code).toBe(1);
    expect(stderr).toContain("is not a Horrra template");
  });

  test("--version and --help", async () => {
    const version = await runCli(["--version"]);
    const pkg = JSON.parse(
      await readFile(join(import.meta.dir, "package.json"), "utf8"),
    ) as { version: string };
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toBe(`create-horrra ${pkg.version}`);

    const help = await runCli(["--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("bun create horrra");
    expect(help.stdout).toContain("--no-git");
  });

  test("without a name it prints usage and exits 1", async () => {
    const { code, stdout } = await runCli([]);

    expect(code).toBe(1);
    expect(stdout).toContain("Usage:");
  });
});

describe("template resolution", () => {
  test("accepts npm version specs", () => {
    expect(isNpmSpec("horrra")).toBe(true);
    expect(isNpmSpec("horrra@0.4.0")).toBe(true);
    expect(isNpmSpec("latest")).toBe(true);
    expect(isNpmSpec("npm:0.5.1")).toBe(true);
    expect(isNpmSpec("./local")).toBe(false);
    expect(isNpmSpec("git@github.com:x/y.git")).toBe(false);

    expect(versionFromSpec("horrra")).toBe("latest");
    expect(versionFromSpec("horrra@0.4.0")).toBe("0.4.0");
    expect(versionFromSpec("npm:1.2.3")).toBe("1.2.3");
  });

  test("rejects a local path that is not a Horrra template", async () => {
    await expect(resolveTemplate(join(workdir, "missing"))).rejects.toBeInstanceOf(ScaffoldError);
  });

  test("downloads and extracts the published template", async () => {
    // Build a tarball shaped like npm's (a single "package/" folder).
    const packRoot = join(workdir, "pack");
    await writeTemplate(join(packRoot, "package"));
    const archive = join(workdir, "horrra.tgz");

    const tar = Bun.spawn(
      ["tar", "-czf", archive, "-C", packRoot, "package"],
      { stdout: "ignore", stderr: "inherit" },
    );
    expect(await tar.exited).toBe(0);

    let server: ReturnType<typeof Bun.serve>;
    server = Bun.serve({
      port: 0,
      async fetch(request): Promise<Response> {
        const path = new URL(request.url).pathname;

        if (path === "/horrra/latest") {
          return Response.json({
            version: "0.0.0-test",
            dist: { tarball: `http://localhost:${server.port}/horrra/-/horrra-0.0.0-test.tgz` },
          });
        }

        if (path.endsWith(".tgz")) {
          return new Response(Bun.file(archive));
        }

        return new Response("not found", { status: 404 });
      },
    });

    try {
      const { stdout, stderr, code } = await runCli(
        ["demo", "--template=latest", `--dir=${output}`, "--no-install", "--no-git"],
        { HORRRA_REGISTRY: `http://localhost:${server.port}` },
      );

      expect(stderr).toBe("");
      expect(code).toBe(0);
      expect(stdout).toContain("horrra@0.0.0-test");
      expect(existsSync(join(output, "demo", "app", "Kernel.ts"))).toBe(true);
      expect(existsSync(join(output, "demo", ".gitignore"))).toBe(true);
    } finally {
      server.stop(true);
    }
  });
});

describe("argument parsing", () => {
  test("defaults", () => {
    const parsed = parseArgs(["my-app"]);

    expect(parsed.options).toMatchObject({
      name: "my-app",
      dir: process.cwd(),
      install: true,
      git: true,
      force: false,
    });
    expect(parsed.options.template).toBeUndefined();
    expect(parsed.help).toBe(false);
    expect(parsed.version).toBe(false);
  });

  test("flags and values", () => {
    const parsed = parseArgs([
      "api",
      "--dir=/tmp/apps",
      "--template=horrra@0.4.0",
      "--no-install",
      "--no-git",
      "--force",
    ]);

    expect(parsed.options).toMatchObject({
      name: "api",
      dir: "/tmp/apps",
      template: "horrra@0.4.0",
      install: false,
      git: false,
      force: true,
    });
  });

  test("help and version flags", () => {
    expect(parseArgs(["--help"]).help).toBe(true);
    expect(parseArgs(["-h"]).help).toBe(true);
    expect(parseArgs(["--version"]).version).toBe(true);
    expect(parseArgs(["-v"]).version).toBe(true);
  });
});
