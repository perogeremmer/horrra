import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Scheduler, type ScheduledTask } from "@horrra/core/Scheduler/Scheduler";
import {
  DatabaseSchedulerLockStore,
  MemorySchedulerLockStore,
} from "@horrra/core/Scheduler/Locks";
import { Database } from "@horrra/core/Database/Database";
import { createScheduler, defaultTasks } from "../../app/Scheduler/tasks";
import { loadConfig } from "@horrra/core/Support/config";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

function task(name: string, run: () => Promise<void> | void, overlap?: boolean): ScheduledTask {
  return { name, cron: "*", run, ...(overlap === undefined ? {} : { overlap }) };
}

describe("MemorySchedulerLockStore", () => {
  test("acquires, blocks a second owner, and releases", async () => {
    const locks = new MemorySchedulerLockStore();

    expect(await locks.acquire("a", "owner-1", 60)).toBe(true);
    expect(await locks.acquire("a", "owner-2", 60)).toBe(false);

    // A non owner cannot release somebody else's lock.
    await locks.release("a", "owner-2");
    expect(await locks.acquire("a", "owner-2", 60)).toBe(false);

    await locks.release("a", "owner-1");
    expect(await locks.acquire("a", "owner-2", 60)).toBe(true);
  });

  test("expired locks can be taken over", async () => {
    let clock = 1_000_000;
    const locks = new MemorySchedulerLockStore(() => clock);

    expect(await locks.acquire("a", "owner-1", 10)).toBe(true);
    clock += 11_000;
    expect(await locks.acquire("a", "owner-2", 10)).toBe(true);
  });
});

describe("DatabaseSchedulerLockStore", () => {
  test("acquire is atomic and expiry allows takeover", async () => {
    let clock = 2_000_000;
    const locks = new DatabaseSchedulerLockStore(() => clock);

    expect(await locks.acquire("scheduler:a", "owner-1", 60)).toBe(true);
    expect(await locks.acquire("scheduler:a", "owner-2", 60)).toBe(false);

    clock += 61_000;
    expect(await locks.acquire("scheduler:a", "owner-2", 60)).toBe(true);

    await locks.release("scheduler:a", "owner-2");
    expect(await locks.acquire("scheduler:a", "owner-3", 60)).toBe(true);

    const rows = await Database.query("SELECT name FROM scheduler_locks");
    expect(rows).toHaveLength(1);
  });

  test("prune removes expired locks", async () => {
    let clock = 3_000_000;
    const locks = new DatabaseSchedulerLockStore(() => clock);

    await locks.acquire("scheduler:a", "owner-1", 10);
    clock += 11_000;

    expect(await locks.prune()).toBe(1);
    expect(await Database.query("SELECT name FROM scheduler_locks")).toHaveLength(0);
  });
});

describe("Scheduler overlap protection", () => {
  test("a second run skips the task while the first holds the lock", async () => {
    const locks = new MemorySchedulerLockStore();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    let firstRuns = 0;
    let secondRuns = 0;

    const first = new Scheduler({ locks, owner: "first" }).register(
      task("slow", async () => {
        firstRuns += 1;
        await gate;
      }),
    );
    const second = new Scheduler({ locks, owner: "second" }).register(
      task("slow", () => {
        secondRuns += 1;
      }),
    );

    const running = first.run("*");
    await Bun.sleep(5);

    const blocked = await second.run("*");
    expect(blocked.skipped).toBe(1);
    expect(blocked.results[0]).toMatchObject({ task: "slow", ok: true, skipped: true });
    expect(secondRuns).toBe(0);

    release();
    await running;

    const after = await second.run("*");
    expect(after.skipped).toBe(0);
    expect(secondRuns).toBe(1);
    expect(firstRuns).toBe(1);
  });

  test("tasks that opt into overlap always run", async () => {
    const locks = new MemorySchedulerLockStore();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let executions = 0;

    const first = new Scheduler({ locks, owner: "first" }).register(
      task("parallel", async () => {
        executions += 1;
        await gate;
      }, true),
    );
    const second = new Scheduler({ locks, owner: "second" }).register(
      task("parallel", () => {
        executions += 1;
      }, true),
    );

    const running = first.run("*");
    await Bun.sleep(5);

    const concurrent = await second.run("*");
    expect(concurrent.skipped).toBe(0);
    expect(executions).toBe(2);

    release();
    await running;
  });

  test("a failing task releases the lock for the next run", async () => {
    const locks = new MemorySchedulerLockStore();
    let attempts = 0;

    const scheduler = new Scheduler({ locks, owner: "owner" }).register(
      task("flaky", () => {
        attempts += 1;
        if (attempts === 1) throw new Error("boom");
      }),
    );

    const first = await scheduler.run("*");
    expect(first.failed).toBe(1);

    const second = await scheduler.run("*");
    expect(second.results[0]).toMatchObject({ ok: true, skipped: false });
    expect(attempts).toBe(2);
  });

  test("database locks coordinate separate schedulers", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let runs = 0;

    const first = createScheduler([
      task("shared", async () => {
        runs += 1;
        await gate;
      }),
    ]);
    const second = createScheduler([
      task("shared", () => {
        runs += 1;
      }),
    ]);

    const running = first.run("*");
    await Bun.sleep(10);
    const blocked = await second.run("*");

    expect(blocked.skipped).toBe(1);
    expect(runs).toBe(1);

    release();
    await running;

    const after = await second.run("*");
    expect(after.skipped).toBe(0);
    expect(runs).toBe(2);
  });

  test("default tasks register every pruner", () => {
    expect(defaultTasks().map((item) => item.name)).toEqual([
      "sessions.prune",
      "refresh_tokens.prune",
      "remember_tokens.prune",
      "rate_limits.prune",
    ]);
  });

  test("lock ttl is configurable", () => {
    expect(loadConfig({ APP_ENV: "test" }).schedulerLockTtlSeconds).toBe(300);
    expect(loadConfig({ APP_ENV: "test", SCHEDULER_LOCK_TTL: "45" }).schedulerLockTtlSeconds).toBe(
      45,
    );
  });
});
