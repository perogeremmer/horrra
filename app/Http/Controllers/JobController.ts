import { z } from "zod";
import { Controller } from "./Controller";
import { Database } from "../../Database/Database";
import { Queue } from "../../Queue/Queue";
import { jobNames } from "../../Queue/Jobs";
import { HttpError } from "../../Support/HttpError";
import type { AppContext } from "../context";

const welcomeEmailSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().max(100).optional(),
  userId: z.coerce.number().int().positive().optional(),
});

export class JobController extends Controller {
  /** GET /api/jobs — daftar job yang terdaftar. */
  index = async (c: AppContext) => {
    const logs = await Database.raw(
      `SELECT id, event, payload, created_at FROM activity_logs ORDER BY id DESC LIMIT 20`,
    );
    return c.json({ jobs: jobNames, driver: Queue.driver.name, recentActivity: logs });
  };

  /** POST /api/jobs/welcome-email — contoh dispatch job. */
  dispatchWelcomeEmail = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = welcomeEmailSchema.safeParse(payload);

    if (!parsed.success) {
      throw HttpError.unprocessable("Payload job tidak valid", parsed.error.flatten());
    }

    await Queue.dispatch("send-welcome-email", {
      ...parsed.data,
      name: parsed.data.name ?? "there",
    });

    return c.json(
      { queued: true, job: "send-welcome-email", payload: parsed.data, driver: Queue.driver.name },
      202,
    );
  };
}
