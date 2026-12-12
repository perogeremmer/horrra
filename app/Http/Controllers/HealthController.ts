import { Controller } from "./Controller";
import { Database } from "@horrra/core/Database/Database";
import { Migrator } from "@horrra/core/Database/Migrator";
import { migrations } from "../../../database/migrations";
import type { AppContext } from "@horrra/core/Http/context";

interface Check {
  ok: boolean;
  driver: string;
  detail?: Record<string, unknown>;
  error?: string;
}

const startedAt = Date.now();

async function runCheck(driver: string, probe?: () => Promise<Record<string, unknown>>): Promise<Check> {
  try {
    const detail = probe ? await probe() : undefined;
    return { ok: true, driver, ...(detail ? { detail } : {}) };
  } catch (error) {
    return { ok: false, driver, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Health endpoints.
 *
 *   GET /api/health        summary plus every check, 503 when the database fails
 *   GET /api/health/live   liveness, never touches dependencies
 *   GET /api/health/ready  readiness, checks the database
 *
 * In production without APP_DEBUG the payload is reduced to status and time,
 * so a public endpoint does not advertise drivers or migration counts.
 */
export class HealthController extends Controller {
  #detail(c: AppContext): boolean {
    const { config } = this.container;
    return config.env !== "production" || config.debug;
  }

  #summary(c: AppContext, checks: Record<string, Check>) {
    const healthy = Object.values(checks).every((check) => check.ok);

    return {
      status: healthy ? "ok" : "degraded",
      app: this.container.config.name,
      env: this.container.config.env,
      time: new Date().toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      requestId: c.get("requestId"),
      checks,
    };
  }

  #redacted(c: AppContext, healthy: boolean) {
    return {
      status: healthy ? "ok" : "degraded",
      time: new Date().toISOString(),
      requestId: c.get("requestId"),
    };
  }

  index = async (c: AppContext) => {
    const { db, queue, sessionStore, storage, mail } = this.container;

    const checks: Record<string, Check> = {
      database: await runCheck(db.name, async () => {
        const status = await new Migrator(db).status(migrations);
        return {
          migrationsApplied: status.applied.length,
          migrationsPending: status.pending.length,
        };
      }),
      queue: await runCheck(queue.name),
      session: await runCheck(sessionStore.name),
      storage: await runCheck(storage.name),
      mail: await runCheck(mail.name),
    };

    const healthy = checks.database?.ok === true;

    if (!this.#detail(c)) {
      return c.json(this.#redacted(c, healthy), healthy ? 200 : 503);
    }

    return c.json(this.#summary(c, checks), healthy ? 200 : 503);
  };

  live = (c: AppContext) => c.json({ status: "ok", time: new Date().toISOString() });

  ready = async (c: AppContext) => {
    const { db } = this.container;

    try {
      await Database.raw("SELECT 1");
      return c.json({ status: "ok", database: this.#detail(c) ? db.name : undefined });
    } catch (error) {
      return c.json(
        {
          status: "unavailable",
          ...(this.#detail(c)
            ? { error: error instanceof Error ? error.message : String(error) }
            : {}),
        },
        503,
      );
    }
  };
}
