import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "../FormRequest";
import { Database } from "../../Database/Database";
import { Queue } from "../../Queue/Queue";
import { jobNames } from "../../Queue/Jobs";
import { HttpError } from "../../Support/HttpError";
import type { AppContext } from "../context";

const welcomeEmailRequest = formRequest(
  z.object({
    email: z.string().trim().email("Email tidak valid"),
    name: z.string().trim().max(100).optional(),
    userId: z.coerce.number().int().positive().optional(),
  }),
  "Payload job tidak valid",
);

export class JobController extends Controller {
  /** GET /api/jobs: daftar job yang terdaftar. */
  index = async (c: AppContext) => {
    const logs = await Database.raw(
      `SELECT id, event, payload, created_at FROM activity_logs ORDER BY id DESC LIMIT 20`,
    );
    return c.json({ jobs: jobNames, driver: Queue.driver.name, recentActivity: logs });
  };

  /** POST /api/jobs/welcome-email: contoh dispatch job. */
  dispatchWelcomeEmail = async (c: AppContext) => {
    const data = await welcomeEmailRequest.validate(c);

    await Queue.dispatch("send-welcome-email", { ...data, name: data.name ?? "there" });

    return c.json(
      { queued: true, job: "send-welcome-email", payload: data, driver: Queue.driver.name },
      202,
    );
  };
}
