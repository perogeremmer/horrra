import { Database } from "../../Database/Database";
import { Mail } from "../../Mail/Mail";

export type JobHandler = (payload: Record<string, unknown>) => Promise<void> | void;

export interface JobDefinition {
  name: string;
  handle: JobHandler;
}

/**
 * Registry job queue. Tambah job baru cukup tambahkan entry di sini.
 * Nama job dipakai oleh `Queue.dispatch("nama-job", payload)`.
 */
export const jobs: Record<string, JobHandler> = {
  /**
   * Contoh job: kirim welcome email lewat Mail facade (driver log di
   * development, Resend di production) + simpan activity log.
   */
  "send-welcome-email": async (payload) => {
    const email = typeof payload.email === "string" ? payload.email : "unknown@example.com";
    const name = typeof payload.name === "string" ? payload.name : "there";

    await Mail.sendTemplate("emails/welcome.eta", {
      to: email,
      subject: "Selamat datang di Horrra",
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

  /** Contoh job housekeeping. */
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
    throw new Error(`Job "${name}" tidak terdaftar. Job tersedia: ${jobNames.join(", ")}`);
  }
  await handler(payload);
}
