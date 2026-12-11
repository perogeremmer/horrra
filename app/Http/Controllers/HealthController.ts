import { Controller } from "./Controller";
import { Database } from "../../Database/Database";
import { Migrator } from "../../Database/Migrator";
import type { AppContext } from "../context";

export class HealthController extends Controller {
  index = async (c: AppContext) => {
    const db = Database.driver;
    let migrations = -1;

    try {
      migrations = (await new Migrator(db).applied()).length;
    } catch (error) {
      console.error("[health] failed to read migrations", error);
    }

    return c.json({
      status: "ok",
      app: this.container.config.name,
      env: this.container.config.env,
      time: new Date().toISOString(),
      requestId: c.get("requestId"),
      database: { driver: db.name, migrations },
      queue: this.container.queue.name,
    });
  };
}
