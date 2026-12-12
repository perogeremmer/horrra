import type { QueueDriver } from "../types";
import { runJob } from "../Jobs";
import { failedJobs } from "../FailedJobs";

export interface MemoryQueueOptions {
  /** Total attempts before the job is considered failed (default 1). */
  maxAttempts?: number;
  /** Base delay between attempts, multiplied by the attempt number (default 5 seconds). */
  backoffSeconds?: number;
  /** For tests. */
  now?: () => number;
}

/**
 * In-memory queue for Bun dev and unit tests.
 * `bun run dev` runs `start()` to process jobs periodically.
 * In tests, call `queue.drain()` to keep things deterministic.
 */
interface MemoryItem {
  name: string;
  payload: Record<string, unknown>;
  attempts: number;
  availableAt: number;
}

export class MemoryQueueDriver implements QueueDriver {
  readonly name = "memory";
  private items: MemoryItem[] = [];
  private readonly maxAttempts: number;
  private readonly backoffSeconds: number;
  private readonly now: () => number;
  private timer: ReturnType<typeof setInterval> | undefined;
  private draining = false;

  /** History of successful jobs (useful for test assertions). */
  readonly processed: string[] = [];
  /** Jobs that failed (does not stop the queue). */
  readonly failures: { name: string; error: string }[] = [];

  constructor(options: MemoryQueueOptions = {}) {
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 1);
    this.backoffSeconds = Math.max(0, options.backoffSeconds ?? 5);
    this.now = options.now ?? Date.now;
  }

  async push(job: string, payload: unknown = {}): Promise<void> {
    this.items.push({
      name: job,
      payload: (payload ?? {}) as Record<string, unknown>,
      attempts: 0,
      availableAt: this.now(),
    });
  }

  get size(): number {
    return this.items.length;
  }

  /** Process every job currently queued. */
  async drain(): Promise<number> {
    let processed = 0;

    for (;;) {
      const index = this.items.findIndex((item) => item.availableAt <= this.now());
      if (index < 0) break;

      const [item] = this.items.splice(index, 1);
      if (!item) break;

      item.attempts += 1;

      try {
        await runJob(item.name, item.payload);
        this.processed.push(item.name);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (item.attempts < this.maxAttempts) {
          // Attempts remain: queue it again after a backoff delay.
          item.availableAt = this.now() + this.backoffSeconds * 1000 * item.attempts;
          this.items.push(item);
        } else {
          this.failures.push({ name: item.name, error: message });
          await failedJobs.record({
            job: item.name,
            payload: item.payload,
            error: message,
            attempts: item.attempts,
          });
        }
      }
      processed += 1;
    }

    return processed;
  }

  /** Start the polling loop (for the dev server). */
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
