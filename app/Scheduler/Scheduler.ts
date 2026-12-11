/**
 * Registry of scheduled tasks (the analogue of `Kernel::schedule()` in Laravel).
 *
 * Horrra does not parse cron itself: Cloudflare already delivers the matching
 * cron expression to the `scheduled(controller)` handler, so tasks only need
 * to be declared with the same expression as in `wrangler.toml`.
 */
import { Log } from "../Support/logger";

export interface ScheduledTask {
  name: string;
  /** Cron expression from `wrangler.toml`; `"*"` means always run. */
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
    if (!task.name.trim()) throw new Error("Scheduled task must have a name");
    if (!task.cron.trim()) throw new Error(`Task "${task.name}" must have a cron expression`);
    if (this.#tasks.some((existing) => existing.name === task.name)) {
      throw new Error(`Task "${task.name}" is already registered`);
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

  /** Tasks matching the cron delivered by the runtime (`"*"` = all). */
  forCron(cron: string): ScheduledTask[] {
    const wanted = cron.trim();
    if (wanted === "*") return [...this.#tasks];

    return this.#tasks.filter((task) => task.cron === wanted);
  }

  /**
   * Run every matching task. A failing task does not stop the other
   * tasks, and the failure is always reported through `TaskResult`.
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
        Log.error("scheduled task failed", { task: task.name, error: message });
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
