import { Database } from "@horrra/core/Database/Database";
import { Mail } from "../../Mail/Mail";

export type JobHandler = (payload: Record<string, unknown>) => Promise<void> | void;

export interface JobDefinition {
  name: string;
  handle: JobHandler;
}

/**
 * Queue job registry. To add a new job, just add an entry here.
 * The job name is used by `Queue.dispatch("job-name", payload)`.
 */
export const jobs: Record<string, JobHandler> = {
  /**
   * Example job: send a welcome email through the Mail facade (log driver in
   * development, Resend in production) plus store an activity log.
   */
  "send-welcome-email": async (payload) => {
    const email = typeof payload.email === "string" ? payload.email : "unknown@example.com";
    const name = typeof payload.name === "string" ? payload.name : "there";

    await Mail.sendTemplate("emails/welcome.eta", {
      to: email,
      subject: "Welcome to Horrra",
      data: { name, email },
    });

    await Database.execute(
      `INSERT INTO activity_logs (event, payload, created_at) VALUES (?, ?, ?)`,
      [
        "send-welcome-email",
        JSON.stringify({ email, name, userId: payload.userId ?? null }),
        new Date().toISOString(),
      ],
    );
  },

  /** Example housekeeping job. */
  "prune-activity-logs": async (payload) => {
    const keep = Number(payload.keep ?? 100);
    await Database.execute(
      `DELETE FROM activity_logs
       WHERE id NOT IN (SELECT id FROM activity_logs ORDER BY id DESC LIMIT ?)`,
      [keep],
    );
  },
};

export const jobNames = Object.keys(jobs);

export async function runJob(name: string, payload: Record<string, unknown> = {}): Promise<void> {
  const handler = jobs[name];
  if (!handler) {
    throw new Error(`Job "${name}" is not registered. Available jobs: ${jobNames.join(", ")}`);
  }
  await handler(payload);
}
