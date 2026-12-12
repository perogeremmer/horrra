import type { CloudflareQueueLike, QueueDriver, QueueEnvelope } from "../types";

/**
 * Cloudflare Queues driver.
 * The producer only needs `send()`; the consumer is handled by `queue()` in src/worker.ts.
 */
export class CloudflareQueueDriver implements QueueDriver {
  readonly name = "cloudflare-queue";
  constructor(private readonly queue: CloudflareQueueLike) {}

  async push(job: string, payload: unknown = {}): Promise<void> {
    const envelope: QueueEnvelope = {
      name: job,
      payload: payload ?? {},
      enqueuedAt: new Date().toISOString(),
    };
    await this.queue.send(envelope);
  }
}
