import { Database } from "@horrra/core/Database/Database";
import { Mail } from "../Mail/Mail";
import type { Notification, Notifiable } from "./Notification";

export interface NotifyResult {
  channels: string[];
}

/**
 * Send a notification over the channels selected by `via()`.
 * The `database` channel writes to the `notifications` table.
 */
export class Notifier {
  async send(notifiable: Notifiable, notification: Notification): Promise<NotifyResult> {
    const channels = [...notification.via()];

    for (const channel of channels) {
      if (channel === "mail") {
        if (!notification.toMail) {
          throw new Error(`${notification.type} has no toMail()`);
        }
        if (!notifiable.email) {
          throw new Error("Notification recipient has no email");
        }

        await Mail.send(notification.toMail(notifiable));
        continue;
      }

      if (channel === "database") {
        const data = notification.toDatabase?.(notifiable) ?? {};

        await Database.execute(
          `INSERT INTO notifications (notifiable_id, type, data, read_at, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
          [Number(notifiable.id), notification.type, JSON.stringify(data), new Date().toISOString()],
        );
      }
    }

    return { channels };
  }
}

export const notifier = new Notifier();
