/**
 * Registry tugas terjadwal (analog `Kernel::schedule()` di Laravel).
 *
 * Horrra tidak mem-parsing cron sendiri: Cloudflare sudah mengirim ekspresi
 * cron yang cocok ke handler `scheduled(controller)`, jadi tugas cukup
 * dideklarasikan dengan ekspresi yang sama seperti di `wrangler.toml`.
 */
import { Log } from "../Support/logger";

export interface ScheduledTask {
  name: string;
  /** Ekspresi cron dari `wrangler.toml`; `"*"` berarti selalu dijalankan. */
  cron: string;
  run(): Promise<void> | void;
}

export interface TaskResult {
  task: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface SchedulerRun {
  cron: string;
  startedAt: Date;
  durationMs: number;
  results: TaskResult[];
  failed: number;
}

export class Scheduler {
  readonly #tasks: ScheduledTask[] = [];

  register(task: ScheduledTask): this {
    if (!task.name.trim()) throw new Error("Tugas terjadwal wajib punya nama");
    if (!task.cron.trim()) throw new Error(`Tugas "${task.name}" wajib punya ekspresi cron`);
    if (this.#tasks.some((existing) => existing.name === task.name)) {
      throw new Error(`Tugas "${task.name}" sudah terdaftar`);
    }

    this.#tasks.push(task);
    return this;
  }

  registerAll(tasks: ScheduledTask[]): this {
    for (const task of tasks) this.register(task);
    return this;
  }

  tasks(): readonly ScheduledTask[] {
    return this.#tasks;
  }

  /** Tugas yang cocok dengan cron yang dikirim runtime (`"*"` = semua). */
  forCron(cron: string): ScheduledTask[] {
    const wanted = cron.trim();
    if (wanted === "*") return [...this.#tasks];

    return this.#tasks.filter((task) => task.cron === wanted);
  }

  /**
   * Jalankan semua tugas yang cocok. Kegagalan satu tugas tidak menghentikan
   * tugas lain, dan selalu dilaporkan lewat `TaskResult`.
   */
  async run(cron: string): Promise<SchedulerRun> {
    const startedAt = new Date();
    const started = performance.now();
    const results: TaskResult[] = [];

    for (const task of this.forCron(cron)) {
      const taskStarted = performance.now();

      try {
        await task.run();
        results.push({
          task: task.name,
          ok: true,
          durationMs: Math.round(performance.now() - taskStarted),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        Log.error("tugas terjadwal gagal", { task: task.name, error: message });
        results.push({
          task: task.name,
          ok: false,
          durationMs: Math.round(performance.now() - taskStarted),
          error: message,
        });
      }
    }

    return {
      cron: cron.trim(),
      startedAt,
      durationMs: Math.round(performance.now() - started),
      results,
      failed: results.filter((result) => !result.ok).length,
    };
  }
}
