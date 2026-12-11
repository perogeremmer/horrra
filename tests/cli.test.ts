import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { migrations } from "../database/migrations";

const ROOT = join(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "horrra.ts");

async function runCli(args: string[], env: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, CLI, ...args], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...env },
  });

  const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
  const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);
  const code = await proc.exited;

  return { stdout, stderr, code };
}

describe("horrra CLI", () => {
  test("--version", async () => {
    const { stdout, code } = await runCli(["--version"]);

    expect(code).toBe(0);
    expect(stdout.trim()).toMatch(/^horrra \d+\.\d+\.\d+$/);
  });

  test("the CLI version follows package.json", async () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      version: string;
    };
    const { stdout } = await runCli(["--version"]);

    expect(stdout.trim()).toBe(`horrra ${pkg.version}`);
  });

  test("--help lists available commands", async () => {
    const { stdout, code } = await runCli(["--help"]);

    expect(code).toBe(0);
    expect(stdout).toContain("Usage:");
    expect(stdout).toContain("run, dev");
    expect(stdout).toContain("migrate:rollback");
    expect(stdout).toContain("seed");
    expect(stdout).toContain("Examples:");
  });

  test("unknown command exits with code 1", async () => {
    const { stdout, stderr, code } = await runCli(["does:not-exist"]);

    expect(code).toBe(1);
    expect(`${stdout}${stderr}`).toContain("Unknown command: does:not-exist");
  });

  test("forwards to package.json scripts (horrra migrate:status)", async () => {
    const { stdout, code } = await runCli(["migrate:status"], { DB_FILE: ":memory:" });

    expect(code).toBe(0);
    expect(stdout).toContain(`Pending (${migrations.length})`);
    expect(stdout).toContain("0001_create_users");
  });
});
