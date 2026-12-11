import { runJob } from "./Jobs";
import { failedJobs } from "./FailedJobs";
import { Log } from "../Support/logger";
import type { MessageBatchLike } from "./types";

export interface ConsumeResult {
  acked: number;
  retried: number;
}

/**
 * Handler `queue()` untuk Cloudflare Workers (dipanggil wrangler/miniflare).
 * Setiap pesan dijalankan sebagai job, ack jika sukses, retry jika gagal.
 */
export interface ConsumeOptions {
  silent?: boolean;
  /** Total percobaan sebelum dilempar ke failed_jobs (default 3). */
  maxAttempts?: number;
}

export async function consumeQueueBatch(
  batch: MessageBatchLike,
  options: ConsumeOptions = {},
): Promise<ConsumeResult> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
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
      const message_ = error instanceof Error ? error.message : String(error);
      const attempts = message.attempts ?? 1;

      if (attempts >= maxAttempts) {
        await failedJobs.record({
          job: message.body.name,
          payload: message.body.payload,
          error: message_,
          attempts,
        });
        message.ack();
        result.acked += 1;

        if (!options.silent) {
          Log.error("job gagal setelah semua percobaan", {
            job: message.body.name,
            messageId: message.id,
            attempts,
            error: String(error),
          });
        }
      } else {
        message.retry();
        result.retried += 1;

        if (!options.silent) {
          Log.warn("job akan dicoba ulang", {
            job: message.body.name,
            messageId: message.id,
            attempts,
            error: String(error),
          });
        }
      }
    }
  }

  return result;
}
