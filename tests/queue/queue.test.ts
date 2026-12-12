import { beforeAll, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Queue } from "@horrra/core/Queue/Queue";
import { MemoryQueueDriver } from "@horrra/core/Queue/drivers/MemoryQueueDriver";
import { consumeQueueBatch } from "@horrra/core/Queue/Consumer";
import { Database } from "@horrra/core/Database/Database";
import type { QueueEnvelope } from "@horrra/core/Queue/types";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

describe("Queue (in-memory)", () => {
  test("dispatch then drain runs the job", async () => {
    await Queue.dispatch("send-welcome-email", {
      email: "budi@example.com",
      name: "Budi",
      userId: 1,
    });

    expect(ctx.queue.size).toBe(1);
    expect(ctx.queue.name).toBe("memory");

    const processed = await ctx.queue.drain();
    expect(processed).toBe(1);
    expect(ctx.queue.processed).toEqual(["send-welcome-email"]);
    expect(ctx.queue.size).toBe(0);

    const log = await Database.first<{ event: string; payload: string }>(
      "SELECT event, payload FROM activity_logs WHERE event = ?",
      ["send-welcome-email"],
    );
    expect(log?.event).toBe("send-welcome-email");
    expect(JSON.parse(log?.payload ?? "{}")).toMatchObject({
      email: "budi@example.com",
      name: "Budi",
    });
  });

  test("an unknown job is recorded as a failure", async () => {
    await ctx.queue.push("unknown-job", {});
    await ctx.queue.drain();

    expect(ctx.queue.failures).toHaveLength(1);
    expect(ctx.queue.failures[0]?.name).toBe("unknown-job");
    expect(ctx.queue.failures[0]?.error).toContain("is not registered");
  });

  test("start() processes jobs periodically then stop()", async () => {
    const queue = new MemoryQueueDriver();
    Queue.use(queue);

    await queue.push("prune-activity-logs", { keep: 1 });
    queue.start(10);

    await new Promise((resolve) => setTimeout(resolve, 60));
    queue.stop();

    expect(queue.processed).toEqual(["prune-activity-logs"]);
  });
});

describe("Consumer Cloudflare Queues", () => {
  test("acks successful jobs and retries failing ones", async () => {
    const acked: string[] = [];
    const retried: string[] = [];

    const makeMessage = (name: string, id: string) => ({
      id,
      body: { name, payload: {}, enqueuedAt: new Date().toISOString() } as QueueEnvelope,
      ack: () => acked.push(id),
      retry: () => retried.push(id),
    });

    const result = await consumeQueueBatch(
      {
        queue: "test-queue",
        messages: [makeMessage("send-welcome-email", "1"), makeMessage("missing-job", "2")],
      },
      { silent: true },
    );

    expect(result).toEqual({ acked: 1, retried: 1 });
    expect(acked).toEqual(["1"]);
    expect(retried).toEqual(["2"]);
  });
});
