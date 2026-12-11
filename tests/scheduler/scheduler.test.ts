import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTestContext, type TestContext } from "../helpers";
import { Scheduler, type ScheduledTask } from "../../app/Scheduler/Scheduler";
import { createScheduler, defaultTasks } from "../../app/Scheduler/tasks";
import { Database } from "../../app/Database/Database";

const ROOT = join(import.meta.dir, "..", "..");

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

function task(name: string, cron: string, run: () => void | Promise<void>): ScheduledTask {
  return { name, cron, run };
}

describe("Scheduler", () => {
  test("validasi registrasi tugas", () => {
    const scheduler = new Scheduler();

    expect(() => scheduler.register(task("a", "0 * * * *", () => {}))).not.toThrow();
    expect(() => scheduler.register(task("a", "0 * * * *", () => {}))).toThrow(/sudah terdaftar/);
    expect(() => scheduler.register(task("", "0 * * * *", () => {}))).toThrow(/wajib punya nama/);
    expect(() => scheduler.register(task("b", " ", () => {}))).toThrow(/ekspresi cron/);
  });

  test("forCron mencocokkan ekspresi dan wildcard", () => {
    const scheduler = new Scheduler().registerAll([
      task("harian", "0 0 * * *", () => {}),
      task("per-jam", "0 * * * *", () => {}),
    ]);

    expect(scheduler.forCron("0 * * * *").map((item) => item.name)).toEqual(["per-jam"]);
    expect(scheduler.forCron("*").map((item) => item.name)).toEqual(["harian", "per-jam"]);
    expect(scheduler.forCron("*/5 * * * *")).toEqual([]);
  });

  test("run menjalankan tugas yang cocok dan mencatat hasilnya", async () => {
    const calls: string[] = [];
    const scheduler = new Scheduler().registerAll([
      task("satu", "0 * * * *", () => {
        calls.push("satu");
      }),
      task("dua", "0 * * * *", async () => {
        calls.push("dua");
      }),
      task("lain", "0 0 * * *", () => {
        calls.push("lain");
      }),
    ]);

    const run = await scheduler.run("0 * * * *");

    expect(calls).toEqual(["satu", "dua"]);
    expect(run.failed).toBe(0);
    expect(run.cron).toBe("0 * * * *");
    expect(run.results.map((result) => result.task)).toEqual(["satu", "dua"]);
    expect(run.results.every((result) => result.ok)).toBe(true);
  });

  test("kegagalan satu tugas tidak menghentikan tugas lain", async () => {
    const calls: string[] = [];
    const scheduler = new Scheduler().registerAll([
      task("gagal", "*", () => {
        throw new Error("db down");
      }),
      task("lanjut", "*", () => {
        calls.push("lanjut");
      }),
    ]);

    const run = await scheduler.run("*");

    expect(calls).toEqual(["lanjut"]);
    expect(run.failed).toBe(1);
    expect(run.results[0]).toMatchObject({ task: "gagal", ok: false, error: "db down" });
    expect(run.results[1]).toMatchObject({ task: "lanjut", ok: true });
  });
});

describe("tugas bawaan", () => {
  test("terdaftar dengan cron yang dipakai wrangler.toml", () => {
    const tasks = defaultTasks();

    expect(tasks.map((item) => item.name)).toEqual(["sessions.prune", "rate_limits.prune"]);
    expect(tasks.map((item) => item.cron)).toEqual(["0 * * * *", "*/15 * * * *"]);
  });

  test("sessions.prune menghapus session kedaluwarsa", async () => {
    const expired = new Date(Date.now() - 60_000).toISOString();
    await Database.execute(
      "INSERT INTO sessions (id, payload, expires_at, last_activity) VALUES (?, ?, ?, ?)",
      ["a".repeat(43), "{}", expired, expired],
    );
    await Database.execute(
      "INSERT INTO sessions (id, payload, expires_at, last_activity) VALUES (?, ?, ?, ?)",
      [
        "b".repeat(43),
        "{}",
        new Date(Date.now() + 60_000).toISOString(),
        new Date().toISOString(),
      ],
    );

    const run = await createScheduler([defaultTasks()[0]!]).run("0 * * * *");

    expect(run.failed).toBe(0);
    const rows = await Database.query<{ id: string }>("SELECT id FROM sessions");
    expect(rows.map((row) => row.id)).toEqual(["b".repeat(43)]);
  });

  test("rate_limits.prune menghapus jendela kedaluwarsa", async () => {
    await Database.execute(
      "INSERT INTO rate_limits (key, hits, expires_at) VALUES (?, ?, ?)",
      ["lama", 3, new Date(Date.now() - 1000).toISOString()],
    );
    await Database.execute(
      "INSERT INTO rate_limits (key, hits, expires_at) VALUES (?, ?, ?)",
      ["baru", 1, new Date(Date.now() + 60_000).toISOString()],
    );

    const run = await createScheduler([defaultTasks()[1]!]).run("*/15 * * * *");

    expect(run.failed).toBe(0);
    const rows = await Database.query<{ key: string }>("SELECT key FROM rate_limits");
    expect(rows.map((row) => row.key)).toEqual(["baru"]);
  });
});

describe("bun run schedule", () => {
  async function runScript(args: string[]) {
    const proc = Bun.spawn([process.execPath, "run", "scripts/schedule.ts", ...args], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, DB_FILE: ":memory:" },
    });

    const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
    const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

    return { stdout, stderr, code: await proc.exited };
  }

  test("menjalankan tugas untuk satu cron", async () => {
    const { stdout, stderr, code } = await runScript(['--cron=0 * * * *']);

    expect(code).toBe(0);
    expect(stdout).toContain("Cron: 0 * * * *");
    expect(stdout).toContain("sessions.prune");
    expect(stdout).not.toContain("rate_limits.prune");
    expect(stderr).toBe("");
  });

  test("tanpa --cron menjalankan semua tugas", async () => {
    const { stdout, code } = await runScript([]);

    expect(code).toBe(0);
    expect(stdout).toContain("sessions.prune");
    expect(stdout).toContain("rate_limits.prune");
  });

  test("cron tanpa tugas memberi daftar yang tersedia", async () => {
    const { stdout, code } = await runScript(["--cron=0 0 1 1 *"]);

    expect(code).toBe(0);
    expect(stdout).toContain("Tidak ada tugas");
    expect(stdout).toContain("0 * * * *");
  });
});
