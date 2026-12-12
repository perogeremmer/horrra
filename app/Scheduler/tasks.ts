import { Scheduler, type ScheduledTask } from "@horrra/core/Scheduler/Scheduler";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { DatabaseRateLimitStore } from "@horrra/core/RateLimit/drivers/DatabaseRateLimitStore";
import { refreshTokens } from "@horrra/core/Auth/RefreshTokens";
import { rememberTokens } from "@horrra/core/Auth/RememberTokens";

/**
 * Default tasks. Their cron expressions must match the ones in
 * `wrangler.toml` (`[triggers] crons = [...]`).
 */
export function defaultTasks(): ScheduledTask[] {
  return [
    {
      name: "sessions.prune",
      cron: "0 * * * *",
      async run() {
        const removed = await new DatabaseSessionStore().prune();
        console.log(`[cron] sessions.prune: ${removed} expired sessions deleted`);
      },
    },
    {
      name: "refresh_tokens.prune",
      cron: "0 * * * *",
      async run() {
        const removed = await refreshTokens.prune();
        console.log(`[cron] refresh_tokens.prune: ${removed} expired or revoked tokens deleted`);
      },
    },
    {
      name: "remember_tokens.prune",
      cron: "0 * * * *",
      async run() {
        const removed = await rememberTokens.prune();
        console.log(`[cron] remember_tokens.prune: ${removed} expired tokens deleted`);
      },
    },
    {
      name: "rate_limits.prune",
      cron: "*/15 * * * *",
      async run() {
        const removed = await new DatabaseRateLimitStore().prune();
        console.log(`[cron] rate_limits.prune: ${removed} expired windows deleted`);
      },
    },
  ];
}

export interface CreateSchedulerOptions {
  lockTtlSeconds?: number;
}

export function createScheduler(
  tasks: ScheduledTask[] = defaultTasks(),
  options: CreateSchedulerOptions = {},
): Scheduler {
  return new Scheduler({ lockTtlSeconds: options.lockTtlSeconds }).registerAll(tasks);
}
