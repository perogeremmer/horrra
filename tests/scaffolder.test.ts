import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SCAFFOLD = join(ROOT, "scripts", "scaffold.ts");

let workdir: string;
let template: string;
let output: string;

/** Fake template: important files + files that must be ignored. */
async function createTemplate(dir: string): Promise<void> {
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
        version: "0.3.0",
        description: "Hono starter",
        license: "MIT",
        homepage: "https://github.com/perogeremmer/horrra",
        repository: { type: "git", url: "git+https://github.com/perogeremmer/horrra.git" },
        bugs: { url: "https://github.com/perogeremmer/horrra/issues" },
        keywords: ["hono"],
        author: "perogeremmer",
        type: "module",
        scripts: { dev: "bun --watch src/server.ts", build: "bun run build:views" },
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
  await write(".gitignore", "node_modules/\n");

  // must be ignored
  await write(".env", "PORT=9999\nSECRET=template-only\n");
  await write(".dev.vars", "SECRET=x\n");
  await write("node_modules/hono/index.js");
  await write(".git/config");
  await write("storage/database.sqlite", "sqlite-bytes");
  await write("dist/bundle.js");
  await write("worker-configuration.d.ts");
}

async function scaffold(args: string[], cwd: string) {
  const proc = Bun.spawn([process.execPath, SCAFFOLD, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, NO_COLOR: "1" },
  });

  const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
  const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

  return { stdout, stderr, code: await proc.exited };
}

function read(path: string) {
  return readFile(path, "utf8");
}

beforeEach(async () => {
  workdir = await mkdtemp(join(tmpdir(), "horrra-new-"));
  template = join(workdir, "template");
  output = join(workdir, "out");

  await createTemplate(template);
  await mkdir(output, { recursive: true });
});

afterEach(async () => {
  await rm(workdir, { recursive: true, force: true });
});

describe("bun run scaffold", () => {
  test("copies the template and rewrites the manifest", async () => {
    const { stdout, code } = await scaffold(
      ["demo", `--template=${template}`, `--dir=${output}`, "--no-install"],
      output,
    );

    expect(code).toBe(0);
    expect(stdout).toContain("demo");

    const target = join(output, "demo");
    expect(existsSync(join(target, "app", "Kernel.ts"))).toBe(true);
    expect(existsSync(join(target, "bin", "horrra.ts"))).toBe(true);
    expect(existsSync(join(target, "database", "migrations", "0001_create_users.ts"))).toBe(true);
    expect(existsSync(join(target, ".env.example"))).toBe(true);
    expect(existsSync(join(target, ".gitignore"))).toBe(true);

    const manifest = JSON.parse(await read(join(target, "package.json")));
    expect(manifest.name).toBe("demo");
    expect(manifest.version).toBe("0.1.0");
    expect(manifest.private).toBe(true);
    expect(manifest.description).toContain("demo");
    // starter metadata is dropped
    expect(manifest.homepage).toBeUndefined();
    expect(manifest.repository).toBeUndefined();
    expect(manifest.bugs).toBeUndefined();
    expect(manifest.keywords).toBeUndefined();
    // project configuration stays intact
    expect(manifest.license).toBe("MIT");
    expect(manifest.scripts.dev).toContain("src/server.ts");
    expect(manifest.bin.horrra).toBe("./bin/horrra.ts");

    // `.env` is generated from the example, not copied from the template
    expect(await read(join(target, ".env"))).toContain('APP_NAME="Horrra"');
    expect(await read(join(target, ".env"))).not.toContain("template-only");
  });

  test("ignores template artifacts", async () => {
    await scaffold(["demo", `--template=${template}`, `--dir=${output}`, "--no-install"], output);

    const target = join(output, "demo");
    expect(existsSync(join(target, "node_modules"))).toBe(false);
    expect(existsSync(join(target, ".git"))).toBe(false);
    expect(existsSync(join(target, "storage", "database.sqlite"))).toBe(false);
    expect(existsSync(join(target, "dist"))).toBe(false);
    expect(existsSync(join(target, ".dev.vars"))).toBe(false);
    expect(existsSync(join(target, "worker-configuration.d.ts"))).toBe(false);
  });

  test("rejects a target directory that is not empty", async () => {
    await mkdir(join(output, "demo"), { recursive: true });
    await writeFile(join(output, "demo", "notes.txt"), "x", "utf8");

    const { code, stderr } = await scaffold(
      ["demo", `--template=${template}`, `--dir=${output}`, "--no-install"],
      output,
    );

    expect(code).toBe(1);
    expect(stderr).toContain("is not empty");
    expect(stderr).toContain("--force");
  });

  test("--force still copies into a non-empty directory", async () => {
    await mkdir(join(output, "demo"), { recursive: true });
    await writeFile(join(output, "demo", "notes.txt"), "x", "utf8");

    const { code } = await scaffold(
      ["demo", `--template=${template}`, `--dir=${output}`, "--no-install", "--force"],
      output,
    );

    expect(code).toBe(0);
    expect(existsSync(join(output, "demo", "app", "Kernel.ts"))).toBe(true);
    expect(existsSync(join(output, "demo", "notes.txt"))).toBe(true);
  });

  test("rejects a template that is not Horrra", async () => {
    const notTemplate = join(workdir, "not-a-template");
    await mkdir(notTemplate, { recursive: true });
    await writeFile(join(notTemplate, "package.json"), '{"name":"other"}', "utf8");

    const { code, stderr } = await scaffold(
      ["demo", `--template=${notTemplate}`, `--dir=${output}`, "--no-install"],
      output,
    );

    expect(code).toBe(1);
    expect(stderr).toContain("is not a Horrra template");
  });

  test("rejects an invalid project name", async () => {
    const { code, stderr } = await scaffold(
      ["bad/name", `--template=${template}`, `--dir=${output}`, "--no-install"],
      output,
    );

    expect(code).toBe(1);
    expect(stderr).toContain("is invalid");
  });

  test("does not copy a copy into itself", async () => {
    // the target sits inside the template
    const { code } = await scaffold(
      ["nested", `--template=${template}`, `--dir=${template}`, "--no-install"],
      template,
    );

    expect(code).toBe(0);
    expect(existsSync(join(template, "nested", "app", "Kernel.ts"))).toBe(true);
    expect(existsSync(join(template, "nested", "nested"))).toBe(false);
  });

  test("without a name it prints usage", async () => {
    const { stdout, code } = await scaffold(["--help"], output);

    expect(code).toBe(0);
    expect(stdout).toContain("bun run scaffold");
    expect(stdout).toContain("--no-install");
  });
});

describe("CLI boundary", () => {
  async function runCli(args: string[], cwd: string) {
    const proc = Bun.spawn([process.execPath, join(ROOT, "bin", "horrra.ts"), ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });

    const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
    const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

    return { stdout, stderr, code: await proc.exited };
  }

  test("the scaffolder is not a horrra command", async () => {
    const { code, output } = await runCli(["scaffold", "demo"], ROOT).then((result) => ({
      code: result.code,
      output: `${result.stdout}${result.stderr}`,
    }));

    expect(code).toBe(1);
    expect(output).toContain("Unknown command: scaffold");
  });

  test("`horrra new` is not a command either", async () => {
    const { code, output } = await runCli(["new", "demo"], ROOT).then((result) => ({
      code: result.code,
      output: `${result.stdout}${result.stderr}`,
    }));

    expect(code).toBe(1);
    expect(output).toContain("Unknown command: new");
  });

  test("--help points project creation to bun create", async () => {
    const { stdout, code } = await runCli(["--help"], ROOT);

    expect(code).toBe(0);
    expect(stdout).toContain("bun create perogeremmer/horrra my-app");
    expect(stdout).not.toContain("Scaffold a new Horrra project");
    // internal scripts do not show up in "Other package.json scripts"
    expect(stdout).not.toContain("  scaffold");
  });
});
