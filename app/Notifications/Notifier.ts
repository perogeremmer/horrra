import { Database } from "../Database/Database";
import { Mail } from "../Mail/Mail";
import type { Notification, Notifiable } from "./Notification";

export interface NotifyResult {
  channels: string[];
}

/**
 * Kirim notifikasi sesuai channel yang dipilih `via()`.
 * Channel `database` menulis ke tabel `notifications`.
 */
export class Notifier {
  async send(notifiable: Notifiable, notification: Notification): Promise<NotifyResult> {
    const channels = [...notification.via()];

    for (const channel of channels) {
      if (channel === "mail") {
        if (!notification.toMail) {
          throw new Error(`${notification.type} tidak punya toMail()`);
        }
        if (!notifiable.email) {
          throw new Error("Penerima notifikasi tidak punya email");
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
