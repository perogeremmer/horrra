import type { QueueDriver } from "../types";
import { runJob } from "../Jobs";

/**
 * Queue in-memory untuk Bun dev & unit test.
 * `bun run dev` menjalankan `start()` untuk memproses job secara periodik.
 * Di test, panggil `queue.drain()` agar deterministic.
 */
export class MemoryQueueDriver implements QueueDriver {
  readonly name = "memory";
  private items: { name: string; payload: Record<string, unknown> }[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private draining = false;

  /** Riwayat job yang sukses (berguna untuk assertion test). */
  readonly processed: string[] = [];
  /** Job yang gagal (tidak menghentikan queue). */
  readonly failures: { name: string; error: string }[] = [];

  async push(job: string, payload: unknown = {}): Promise<void> {
    this.items.push({
      name: job,
      payload: (payload ?? {}) as Record<string, unknown>,
    });
  }

  get size(): number {
    return this.items.length;
  }

  /** Proses semua job yang antre saat ini. */
  async drain(): Promise<number> {
    let processed = 0;

    while (this.items.length > 0) {
      const item = this.items.shift();
      if (!item) break;

      try {
        await runJob(item.name, item.payload);
        this.processed.push(item.name);
      } catch (error) {
        this.failures.push({
          name: item.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      processed += 1;
    }

    return processed;
  }

  /** Mulai polling loop (untuk dev server). */
  start(intervalMs = 100): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.draining) return;
      this.draining = true;
      void this.drain().finally(() => {
        this.draining = false;
      });
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  clear(): void {
    this.items = [];
    this.processed.length = 0;
    this.failures.length = 0;
  }
}
