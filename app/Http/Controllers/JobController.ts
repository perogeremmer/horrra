import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "@horrra/core/Http/FormRequest";
import { Database } from "@horrra/core/Database/Database";
import { Queue } from "@horrra/core/Queue/Queue";
import { jobNames } from "@horrra/core/Queue/Jobs";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { AppContext } from "@horrra/core/Http/context";

const welcomeEmailRequest = formRequest(
  z.object({
    email: z.string().trim().email("Invalid email"),
    name: z.string().trim().max(100).optional(),
    userId: z.coerce.number().int().positive().optional(),
  }),
  "Invalid job payload",
);

export class JobController extends Controller {
  /** GET /api/jobs: list of registered jobs. */
  index = async (c: AppContext) => {
    const logs = await Database.raw(
      `SELECT id, event, payload, created_at FROM activity_logs ORDER BY id DESC LIMIT 20`,
    );
    return c.json({ jobs: jobNames, driver: Queue.driver.name, recentActivity: logs });
  };

  /** POST /api/jobs/welcome-email: job dispatch example. */
  dispatchWelcomeEmail = async (c: AppContext) => {
    const data = await welcomeEmailRequest.validate(c);

    await Queue.dispatch("send-welcome-email", { ...data, name: data.name ?? "there" });

    return c.json(
      { queued: true, job: "send-welcome-email", payload: data, driver: Queue.driver.name },
      202,
    );
  };
}
