import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTestContext, type TestContext } from "../helpers";
import { failedJobs } from "../../app/Queue/FailedJobs";
import { MemoryQueueDriver } from "../../app/Queue/drivers/MemoryQueueDriver";
import { consumeQueueBatch } from "../../app/Queue/Consumer";
import type { MessageBatchLike } from "../../app/Queue/types";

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

  test("retry berhasil menghapus baris", async () => {
    const id = await failedJobs.record({
      job: "prune-activity-logs",
      payload: { keep: 5 },
      error: "sementara",
    });

    const ok = await failedJobs.retry(id!);

    expect(ok).toBe(true);
    expect(await failedJobs.find(id!)).toBeNull();
    expect(await failedJobs.count()).toBe(0);
  });

  test("retry gagal menambah attempts dan menyimpan error baru", async () => {
    const id = await failedJobs.record({ job: "job-tidak-ada", payload: {}, error: "awal" });

    const ok = await failedJobs.retry(id!);

    expect(ok).toBe(false);
    const row = await failedJobs.find(id!);
    expect(row?.attempts).toBe(2);
    expect(row?.error).toContain("tidak terdaftar");
  });

  test("retryAll dan forget/flush", async () => {
    const good = await failedJobs.record({ job: "prune-activity-logs", payload: { keep: 1 }, error: "x" });
    await failedJobs.record({ job: "job-tidak-ada", payload: {}, error: "y" });

    const result = await failedJobs.retryAll();
    expect(result).toEqual({ retried: 1, stillFailing: 1 });
    expect(await failedJobs.find(good!)).toBeNull();

    const remaining = await failedJobs.list();
    expect(await failedJobs.forget(remaining[0]!.id)).toBe(true);
    expect(await failedJobs.forget(remaining[0]!.id)).toBe(false);

    await failedJobs.record({ job: "job-tidak-ada", payload: {}, error: "z" });
    expect(await failedJobs.flush()).toBe(1);
    expect(await failedJobs.count()).toBe(0);
  });

  test("retry id yang tidak ada mengembalikan false", async () => {
    expect(await failedJobs.retry(999)).toBe(false);
  });
});

describe("MemoryQueueDriver", () => {
  test("maxAttempts 1 langsung mencatat failed job", async () => {
    const queue = new MemoryQueueDriver({ maxAttempts: 1 });

    await queue.push("job-tidak-ada", {});
    await queue.drain();

    expect(queue.failures).toHaveLength(1);
    expect(queue.size).toBe(0);
    expect(await failedJobs.count()).toBe(1);
  });

  test("maxAttempts 3 dengan backoff mencoba ulang sebelum menyerah", async () => {
    let clock = 1_000_000;
    const queue = new MemoryQueueDriver({
      maxAttempts: 3,
      backoffSeconds: 10,
      now: () => clock,
    });

    await queue.push("job-tidak-ada", { a: 1 });

    await queue.drain(); // percobaan 1
    expect(queue.size).toBe(1);
    expect(await failedJobs.count()).toBe(0);

    await queue.drain(); // masih dalam backoff
    expect(queue.size).toBe(1);
    expect(await failedJobs.count()).toBe(0);

    clock += 10_000;
    await queue.drain(); // percobaan 2
    expect(await failedJobs.count()).toBe(0);

    clock += 20_000;
    await queue.drain(); // percobaan 3, habis
    expect(queue.size).toBe(0);
    expect(await failedJobs.count()).toBe(1);

    const row = (await failedJobs.list())[0];
    expect(row?.attempts).toBe(3);
    expect(row?.job).toBe("job-tidak-ada");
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

  test("percobaan di bawah batas memakai retry()", async () => {
    const failing = makeMessage("job-tidak-ada", "1", 1);
    const batch: MessageBatchLike = { queue: "test", messages: [failing.message] };

    const result = await consumeQueueBatch(batch, { silent: true, maxAttempts: 3 });

    expect(result).toEqual({ acked: 0, retried: 1 });
    expect(failing.calls).toEqual(["retry"]);
    expect(await failedJobs.count()).toBe(0);
  });

  test("percobaan terakhir dicatat ke failed_jobs lalu ack", async () => {
    const failing = makeMessage("job-tidak-ada", "2", 3);
    const batch: MessageBatchLike = { queue: "test", messages: [failing.message] };

    const result = await consumeQueueBatch(batch, { silent: true, maxAttempts: 3 });

    expect(result).toEqual({ acked: 1, retried: 0 });
    expect(failing.calls).toEqual(["ack"]);

    const row = (await failedJobs.list())[0];
    expect(row?.job).toBe("job-tidak-ada");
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

  test("daftar kosong", async () => {
    const { stdout, code } = await run(["--failed"]);

    expect(code).toBe(0);
    expect(stdout).toContain("Tidak ada failed job");
  });

  test("--id wajib untuk retry dan forget", async () => {
    const retry = await run(["--retry"]);
    expect(retry.code).toBe(1);
    expect(retry.stderr).toContain("--id wajib");

    const forget = await run(["--forget"]);
    expect(forget.code).toBe(1);
  });

  test("retry job yang tidak ada melaporkan gagal", async () => {
    const { code, stdout } = await run(["--retry", "--id=99"]);

    expect(code).toBe(1);
    expect(stdout).toContain("masih gagal");
  });

  test("flush pada database kosong", async () => {
    const { code, stdout } = await run(["--flush"]);

    expect(code).toBe(0);
    expect(stdout).toContain("0 failed job dihapus");
  });

});
