import { Controller } from "./Controller";
import { Database } from "@horrra/core/Database/Database";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { AppContext, AuthUser } from "@horrra/core/Http/context";

interface NotificationRow {
  id: number;
  type: string;
  data: string;
  read_at: string | null;
  created_at: string;
}

function toPublic(row: NotificationRow) {
  let data: unknown = {};
  try {
    data = JSON.parse(row.data);
  } catch {
    data = { raw: row.data };
  }

  return { ...row, data, read: row.read_at !== null };
}

/** Notifications owned by the logged in user (database channel). */
export class NotificationController extends Controller {
  #user(c: AppContext): AuthUser {
    const user = c.get("user");
    if (!user) throw HttpError.unauthorized("Not logged in");
    return user;
  }

  /** GET /api/notifications */
  index = async (c: AppContext) => {
    const user = this.#user(c);
    const unreadOnly = c.req.query("unread") === "1";

    const rows = await Database.raw<NotificationRow>(
      `SELECT id, type, data, read_at, created_at FROM notifications
       WHERE notifiable_id = ?${unreadOnly ? " AND read_at IS NULL" : ""}
       ORDER BY id DESC LIMIT 50`,
      [Number(user.id)],
    );

    return c.json({ data: rows.map(toPublic), unread: rows.filter((row) => row.read_at === null).length });
  };

  /** POST /api/notifications/:id/read */
  markAsRead = async (c: AppContext) => {
    const user = this.#user(c);
    const id = this.numericParam(c, "id");

    const row = await Database.first<NotificationRow>(
      "SELECT id, notifiable_id, read_at FROM notifications WHERE id = ? AND notifiable_id = ? LIMIT 1",
      [id, Number(user.id)],
    );
    if (!row) throw HttpError.notFound(`Notification ${id} not found`);

    if (row.read_at === null) {
      await Database.execute("UPDATE notifications SET read_at = ? WHERE id = ?", [
        new Date().toISOString(),
        id,
      ]);
    }

    return c.json({ data: { id, read: true } });
  };
}
