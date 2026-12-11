import { runJob } from "./Jobs";
import type { MessageBatchLike } from "./types";

export interface ConsumeResult {
  acked: number;
  retried: number;
}

/**
 * Handler `queue()` untuk Cloudflare Workers (dipanggil wrangler/miniflare).
 * Setiap pesan dijalankan sebagai job, ack jika sukses, retry jika gagal.
 */
export async function consumeQueueBatch(
  batch: MessageBatchLike,
  options: { silent?: boolean } = {},
): Promise<ConsumeResult> {
  const result: ConsumeResult = { acked: 0, retried: 0 };

  for (const message of batch.messages) {
    try {
      await runJob(message.body.name, (message.body.payload ?? {}) as Record<string, unknown>);
      message.ack();
      result.acked += 1;
      if (!options.silent) {
        console.log(`[queue] ack ${message.body.name} (id=${message.id})`);
      }
    } catch (error) {
      message.retry();
      result.retried += 1;
      if (!options.silent) {
        console.error(`[queue] retry ${message.body.name} (id=${message.id})`, error);
      }
    }
  }

  return result;
}
