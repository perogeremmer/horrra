import type { CloudflareQueueLike, QueueDriver, QueueEnvelope } from "../types";

/**
 * Driver Cloudflare Queues.
 * Producer hanya perlu `send()`; consumer ditangani `queue()` di src/worker.ts.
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
