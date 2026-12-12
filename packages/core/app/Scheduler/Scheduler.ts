import { Log } from "@horrra/core/Support/logger";
import {
  DatabaseSchedulerLockStore,
  newLockOwner,
  type SchedulerLockStore,
} from "./Locks";

export interface ScheduledTask {
  name: string;
  /** Cron expression from wrangler.toml; "*" always runs. */
  cron: string;
  /** Allow two runs at once. Off by default, so cron retries cannot pile up. */
  overlap?: boolean;
  run(): Promise<void> | void;
}

export interface TaskResult {
  task: string;
  ok: boolean;
  skipped: boolean;
  durationMs: number;
  error?: string;
}

export interface SchedulerRun {
  cron: string;
  startedAt: Date;
  durationMs: number;
  results: TaskResult[];
  failed: number;
  skipped: number;
}

export interface SchedulerOptions {
  /** How long a task may hold its lock before another run may take over. */
  lockTtlSeconds?: number;
  /** Lock backend. Defaults to the database so isolates coordinate. */
  locks?: SchedulerLockStore;
  /** Unique id for this run; used to release only our own locks. */
  owner?: string;
}

export class Scheduler {
  readonly #tasks: ScheduledTask[] = [];
  readonly #lockTtlSeconds: number;
  readonly #locks: SchedulerLockStore;
  readonly #owner: string;

  constructor(options: SchedulerOptions = {}) {
    this.#lockTtlSeconds = Math.max(1, options.lockTtlSeconds ?? 300);
    this.#locks = options.locks ?? new DatabaseSchedulerLockStore();
    this.#owner = options.owner ?? newLockOwner();
  }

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

  /** Tasks that match the cron the runtime sent ("*" means everything). */
  forCron(cron: string): ScheduledTask[] {
    const wanted = cron.trim();
    if (wanted === "*") return [...this.#tasks];

    return this.#tasks.filter((task) => task.cron === wanted);
  }

  /**
   * Run matching tasks. Each task takes a lock first (unless it opts into
   * `overlap`), so two isolates firing the same cron cannot run it twice.
   * A failing task is reported and never stops the others.
   */
  async run(cron: string): Promise<SchedulerRun> {
    const startedAt = new Date();
    const started = performance.now();
    const results: TaskResult[] = [];

    for (const task of this.forCron(cron)) {
      const lockName = `scheduler:${task.name}`;
      const locked = task.overlap === true ? true : await this.#locks.acquire(lockName, this.#owner, this.#lockTtlSeconds);

      if (!locked) {
        results.push({ task: task.name, ok: true, skipped: true, durationMs: 0 });
        Log.info("scheduled task skipped, another run holds the lock", { task: task.name });
        continue;
      }

      const taskStarted = performance.now();

      try {
        await task.run();
        results.push({
          task: task.name,
          ok: true,
          skipped: false,
          durationMs: Math.round(performance.now() - taskStarted),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        Log.error("scheduled task failed", { task: task.name, error: message });
        results.push({
          task: task.name,
          ok: false,
          skipped: false,
          durationMs: Math.round(performance.now() - taskStarted),
          error: message,
        });
      } finally {
        if (task.overlap !== true) await this.#locks.release(lockName, this.#owner);
      }
    }

    return {
      cron: cron.trim(),
      startedAt,
      durationMs: Math.round(performance.now() - started),
      results,
      failed: results.filter((result) => !result.ok).length,
      skipped: results.filter((result) => result.skipped).length,
    };
  }
}
