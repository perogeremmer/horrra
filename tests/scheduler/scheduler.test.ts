import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTestContext, type TestContext } from "../helpers";
import { Scheduler, type ScheduledTask } from "@horrra/core/Scheduler/Scheduler";
import { createScheduler, defaultTasks } from "../../app/Scheduler/tasks";
import { Database } from "@horrra/core/Database/Database";

const ROOT = join(import.meta.dir, "..", "..");

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

function task(name: string, cron: string, run: () => void | Promise<void>): ScheduledTask {
  return { name, cron, run };
}

describe("Scheduler", () => {
  test("validates task registration", () => {
    const scheduler = new Scheduler();

    expect(() => scheduler.register(task("a", "0 * * * *", () => {}))).not.toThrow();
    expect(() => scheduler.register(task("a", "0 * * * *", () => {}))).toThrow(/is already registered/);
    expect(() => scheduler.register(task("", "0 * * * *", () => {}))).toThrow(/must have a name/);
    expect(() => scheduler.register(task("b", " ", () => {}))).toThrow(/must have a cron expression/);
  });

  test("forCron matches expressions and wildcards", () => {
    const scheduler = new Scheduler().registerAll([
      task("daily", "0 0 * * *", () => {}),
      task("hourly", "0 * * * *", () => {}),
    ]);

    expect(scheduler.forCron("0 * * * *").map((item) => item.name)).toEqual(["hourly"]);
    expect(scheduler.forCron("*").map((item) => item.name)).toEqual(["daily", "hourly"]);
    expect(scheduler.forCron("*/5 * * * *")).toEqual([]);
  });

  test("run executes the matching tasks and records the results", async () => {
    const calls: string[] = [];
    const scheduler = new Scheduler().registerAll([
      task("one", "0 * * * *", () => {
        calls.push("one");
      }),
      task("two", "0 * * * *", async () => {
        calls.push("two");
      }),
      task("other", "0 0 * * *", () => {
        calls.push("other");
      }),
    ]);

    const run = await scheduler.run("0 * * * *");

    expect(calls).toEqual(["one", "two"]);
    expect(run.failed).toBe(0);
    expect(run.cron).toBe("0 * * * *");
    expect(run.results.map((result) => result.task)).toEqual(["one", "two"]);
    expect(run.results.every((result) => result.ok)).toBe(true);
  });

  test("one failing task does not stop the others", async () => {
    const calls: string[] = [];
    const scheduler = new Scheduler().registerAll([
      task("failing", "*", () => {
        throw new Error("db down");
      }),
      task("next", "*", () => {
        calls.push("next");
      }),
    ]);

    const run = await scheduler.run("*");

    expect(calls).toEqual(["next"]);
    expect(run.failed).toBe(1);
    expect(run.results[0]).toMatchObject({ task: "failing", ok: false, error: "db down" });
    expect(run.results[1]).toMatchObject({ task: "next", ok: true });
  });
});

describe("default tasks", () => {
  test("registered with the cron used by wrangler.toml", () => {
    const tasks = defaultTasks();

    expect(tasks.map((item) => item.name)).toEqual([
      "sessions.prune",
      "refresh_tokens.prune",
      "remember_tokens.prune",
      "rate_limits.prune",
    ]);
    expect(tasks.map((item) => item.cron)).toEqual([
      "0 * * * *",
      "0 * * * *",
      "0 * * * *",
      "*/15 * * * *",
    ]);
  });

  test("sessions.prune deletes expired sessions", async () => {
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

    const run = await createScheduler([defaultTasks().find((task) => task.name === "sessions.prune")!]).run("0 * * * *");

    expect(run.failed).toBe(0);
    const rows = await Database.query<{ id: string }>("SELECT id FROM sessions");
    expect(rows.map((row) => row.id)).toEqual(["b".repeat(43)]);
  });

  test("rate_limits.prune deletes expired windows", async () => {
    await Database.execute(
      "INSERT INTO rate_limits (key, hits, expires_at) VALUES (?, ?, ?)",
      ["old", 3, new Date(Date.now() - 1000).toISOString()],
    );
    await Database.execute(
      "INSERT INTO rate_limits (key, hits, expires_at) VALUES (?, ?, ?)",
      ["new", 1, new Date(Date.now() + 60_000).toISOString()],
    );

    const run = await createScheduler([defaultTasks().find((task) => task.name === "rate_limits.prune")!]).run("*/15 * * * *");

    expect(run.failed).toBe(0);
    const rows = await Database.query<{ key: string }>("SELECT key FROM rate_limits");
    expect(rows.map((row) => row.key)).toEqual(["new"]);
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

  test("runs the tasks for a single cron", async () => {
    const { stdout, stderr, code } = await runScript(['--cron=0 * * * *']);

    expect(code).toBe(0);
    expect(stdout).toContain("Cron: 0 * * * *");
    expect(stdout).toContain("sessions.prune");
    expect(stdout).not.toContain("rate_limits.prune");
    expect(stderr).toBe("");
  });

  test("without --cron it runs every task", async () => {
    const { stdout, code } = await runScript([]);

    expect(code).toBe(0);
    expect(stdout).toContain("sessions.prune");
    expect(stdout).toContain("rate_limits.prune");
  });

  test("a cron without tasks lists the available ones", async () => {
    const { stdout, code } = await runScript(["--cron=0 0 1 1 *"]);

    expect(code).toBe(0);
    expect(stdout).toContain("No task for cron");
    expect(stdout).toContain("0 * * * *");
  });
});
