import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTestContext, type TestContext } from "../helpers";
import { failedJobs } from "@horrra/core/Queue/FailedJobs";
import { MemoryQueueDriver } from "@horrra/core/Queue/drivers/MemoryQueueDriver";
import { consumeQueueBatch } from "@horrra/core/Queue/Consumer";
import type { MessageBatchLike } from "@horrra/core/Queue/types";

const ROOT = join(import.meta.dir, "..", "..");

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("failedJobs", () => {
  test("record, list, find, count", async () => {
    const id = await failedJobs.record({
      job: "send-welcome-email",
      payload: { email: "a@b.c" },
      error: "smtp down",
      attempts: 3,
    });

    expect(id).toBeGreaterThan(0);
    expect(await failedJobs.count()).toBe(1);

    const rows = await failedJobs.list();
    expect(rows[0]).toMatchObject({ job: "send-welcome-email", attempts: 3, error: "smtp down" });
    expect(rows[0]?.uuid.length).toBeGreaterThan(10);
    expect(await failedJobs.find(id!)).toMatchObject({ job: "send-welcome-email" });
  });

  test("a successful retry deletes the row", async () => {
    const id = await failedJobs.record({
      job: "prune-activity-logs",
      payload: { keep: 5 },
      error: "temporary",
    });

    const ok = await failedJobs.retry(id!);

    expect(ok).toBe(true);
    expect(await failedJobs.find(id!)).toBeNull();
    expect(await failedJobs.count()).toBe(0);
  });

  test("a failed retry increments attempts and stores the new error", async () => {
    const id = await failedJobs.record({ job: "unknown-job", payload: {}, error: "initial" });

    const ok = await failedJobs.retry(id!);

    expect(ok).toBe(false);
    const row = await failedJobs.find(id!);
    expect(row?.attempts).toBe(2);
    expect(row?.error).toContain("is not registered");
  });

  test("retryAll and forget/flush", async () => {
    const good = await failedJobs.record({ job: "prune-activity-logs", payload: { keep: 1 }, error: "x" });
    await failedJobs.record({ job: "unknown-job", payload: {}, error: "y" });

    const result = await failedJobs.retryAll();
    expect(result).toEqual({ retried: 1, stillFailing: 1 });
    expect(await failedJobs.find(good!)).toBeNull();

    const remaining = await failedJobs.list();
    expect(await failedJobs.forget(remaining[0]!.id)).toBe(true);
    expect(await failedJobs.forget(remaining[0]!.id)).toBe(false);

    await failedJobs.record({ job: "unknown-job", payload: {}, error: "z" });
    expect(await failedJobs.flush()).toBe(1);
    expect(await failedJobs.count()).toBe(0);
  });

  test("retrying an id that does not exist returns false", async () => {
    expect(await failedJobs.retry(999)).toBe(false);
  });
});

describe("MemoryQueueDriver", () => {
  test("maxAttempts 1 records a failed job right away", async () => {
    const queue = new MemoryQueueDriver({ maxAttempts: 1 });

    await queue.push("unknown-job", {});
    await queue.drain();

    expect(queue.failures).toHaveLength(1);
    expect(queue.size).toBe(0);
    expect(await failedJobs.count()).toBe(1);
  });

  test("maxAttempts 3 with backoff retries before giving up", async () => {
    let clock = 1_000_000;
    const queue = new MemoryQueueDriver({
      maxAttempts: 3,
      backoffSeconds: 10,
      now: () => clock,
    });

    await queue.push("unknown-job", { a: 1 });

    await queue.drain(); // attempt 1
    expect(queue.size).toBe(1);
    expect(await failedJobs.count()).toBe(0);

    await queue.drain(); // still inside the backoff window
    expect(queue.size).toBe(1);
    expect(await failedJobs.count()).toBe(0);

    clock += 10_000;
    await queue.drain(); // attempt 2
    expect(await failedJobs.count()).toBe(0);

    clock += 20_000;
    await queue.drain(); // attempt 3, attempts exhausted
    expect(queue.size).toBe(0);
    expect(await failedJobs.count()).toBe(1);

    const row = (await failedJobs.list())[0];
    expect(row?.attempts).toBe(3);
    expect(row?.job).toBe("unknown-job");
    expect(row?.payload).toContain("\"a\":1");
  });
});

describe("consumer Cloudflare Queues", () => {
  function makeMessage(name: string, id: string, attempts = 1) {
    const calls: string[] = [];
    return {
      message: {
        id,
        body: { name, payload: {}, enqueuedAt: new Date().toISOString() },
        attempts,
        ack: () => calls.push("ack"),
        retry: () => calls.push("retry"),
      },
      calls,
    };
  }

  test("an attempt below the limit uses retry()", async () => {
    const failing = makeMessage("unknown-job", "1", 1);
    const batch: MessageBatchLike = { queue: "test", messages: [failing.message] };

    const result = await consumeQueueBatch(batch, { silent: true, maxAttempts: 3 });

    expect(result).toEqual({ acked: 0, retried: 1 });
    expect(failing.calls).toEqual(["retry"]);
    expect(await failedJobs.count()).toBe(0);
  });

  test("the last attempt is recorded to failed_jobs then acked", async () => {
    const failing = makeMessage("unknown-job", "2", 3);
    const batch: MessageBatchLike = { queue: "test", messages: [failing.message] };

    const result = await consumeQueueBatch(batch, { silent: true, maxAttempts: 3 });

    expect(result).toEqual({ acked: 1, retried: 0 });
    expect(failing.calls).toEqual(["ack"]);

    const row = (await failedJobs.list())[0];
    expect(row?.job).toBe("unknown-job");
    expect(row?.attempts).toBe(3);
  });
});

describe("CLI queue", () => {
  async function run(args: string[] = []) {
    const proc = Bun.spawn([process.execPath, "run", `scripts/queue.ts`, ...args], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, DB_FILE: ":memory:" },
    });

    const stdout = await Bun.readableStreamToText(proc.stdout as ReadableStream<Uint8Array>);
    const stderr = await Bun.readableStreamToText(proc.stderr as ReadableStream<Uint8Array>);

    return { stdout, stderr, code: await proc.exited };
  }

  test("empty list", async () => {
    const { stdout, code } = await run(["--failed"]);

    expect(code).toBe(0);
    expect(stdout).toContain("No failed jobs");
  });

  test("--id is required for retry and forget", async () => {
    const retry = await run(["--retry"]);
    expect(retry.code).toBe(1);
    expect(retry.stderr).toContain("--id is required");

    const forget = await run(["--forget"]);
    expect(forget.code).toBe(1);
  });

  test("retrying a missing job reports failure", async () => {
    const { code, stdout } = await run(["--retry", "--id=99"]);

    expect(code).toBe(1);
    expect(stdout).toContain("still failing");
  });

  test("flush on an empty database", async () => {
    const { code, stdout } = await run(["--flush"]);

    expect(code).toBe(0);
    expect(stdout).toContain("0 failed jobs deleted");
  });

});
