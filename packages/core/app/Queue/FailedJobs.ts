import { Database } from "@horrra/core/Database/Database";
import type { Row } from "@horrra/core/Database/types";
import { randomToken } from "@horrra/core/Support/encoding";
import { runJob } from "./Jobs";
import { Log } from "@horrra/core/Support/logger";

export interface FailedJobRow extends Row {
  id: number;
  uuid: string;
  job: string;
  payload: string;
  error: string;
  attempts: number;
  failed_at: string;
}

export interface RecordFailedJobInput {
  job: string;
  payload: unknown;
  error: string;
  attempts?: number;
}

export interface RetryResult {
  retried: number;
  stillFailing: number;
}

function parsePayload(payload: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(payload) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Failed job storage (analogue of Laravel's `failed_jobs` table).
 *
 * Records jobs that have exhausted their attempts; they can be retried from the CLI.
 * Recording must never fail the queue, so database errors are only logged.
 */
export const failedJobs = {
  async record(input: RecordFailedJobInput): Promise<number | null> {
    try {
      const result = await Database.execute(
        `INSERT INTO failed_jobs (uuid, job, payload, error, attempts, failed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          randomToken(16),
          input.job,
          JSON.stringify(input.payload ?? {}),
          input.error.slice(0, 2000),
          input.attempts ?? 1,
          new Date().toISOString(),
        ],
      );

      return typeof result.lastInsertId === "number" ? result.lastInsertId : null;
    } catch (error) {
      Log.error("failed to record failed job", { error: String(error) });
      return null;
    }
  },

  async list(limit = 50): Promise<FailedJobRow[]> {
    return Database.raw<FailedJobRow>(
      "SELECT * FROM failed_jobs ORDER BY id DESC LIMIT ?",
      [Math.max(1, Math.min(500, limit))],
    );
  },

  async find(id: number): Promise<FailedJobRow | null> {
    return Database.first<FailedJobRow>("SELECT * FROM failed_jobs WHERE id = ? LIMIT 1", [id]);
  },

  async count(): Promise<number> {
    const row = await Database.first<{ total: number | string }>(
      "SELECT COUNT(*) AS total FROM failed_jobs",
    );
    return Number(row?.total ?? 0);
  },

  /** Run one job again; the row is deleted when it succeeds. */
  async retry(id: number, runner: typeof runJob = runJob): Promise<boolean> {
    const row = await failedJobs.find(id);
    if (!row) return false;

    try {
      await runner(row.job, parsePayload(row.payload));
      await Database.execute("DELETE FROM failed_jobs WHERE id = ?", [id]);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      await Database.execute(
        "UPDATE failed_jobs SET attempts = attempts + 1, error = ?, failed_at = ? WHERE id = ?",
        [message.slice(0, 2000), new Date().toISOString(), id],
      );
      return false;
    }
  },

  async retryAll(runner: typeof runJob = runJob): Promise<RetryResult> {
    const rows = await failedJobs.list(500);
    const result: RetryResult = { retried: 0, stillFailing: 0 };

    for (const row of rows) {
      if (await failedJobs.retry(row.id, runner)) result.retried += 1;
      else result.stillFailing += 1;
    }

    return result;
  },

  async forget(id: number): Promise<boolean> {
    const result = await Database.execute("DELETE FROM failed_jobs WHERE id = ?", [id]);
    return result.changes > 0;
  },

  async flush(): Promise<number> {
    const result = await Database.execute("DELETE FROM failed_jobs");
    return result.changes;
  },
};
