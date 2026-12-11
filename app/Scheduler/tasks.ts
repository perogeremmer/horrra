import { Scheduler, type ScheduledTask } from "./Scheduler";
import { DatabaseSessionStore } from "../Session/drivers/DatabaseSessionStore";
import { DatabaseRateLimitStore } from "../RateLimit/drivers/DatabaseRateLimitStore";

/**
 * Tugas bawaan. Ekspresi cron-nya harus sama dengan yang ada di
 * `wrangler.toml` (`[triggers] crons = [...]`).
 */
export function defaultTasks(): ScheduledTask[] {
  return [
    {
      name: "sessions.prune",
      cron: "0 * * * *",
      async run() {
        const removed = await new DatabaseSessionStore().prune();
        console.log(`[cron] sessions.prune: ${removed} session kedaluwarsa dihapus`);
      },
    },
    {
      name: "rate_limits.prune",
      cron: "*/15 * * * *",
      async run() {
        const removed = await new DatabaseRateLimitStore().prune();
        console.log(`[cron] rate_limits.prune: ${removed} jendela kedaluwarsa dihapus`);
      },
    },
  ];
}

export function createScheduler(tasks: ScheduledTask[] = defaultTasks()): Scheduler {
  return new Scheduler().registerAll(tasks);
}
