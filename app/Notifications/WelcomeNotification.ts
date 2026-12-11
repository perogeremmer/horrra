import type { MailMessage } from "../Mail/types";
import { Notification, type Notifiable } from "./Notification";

/** Notifikasi contoh: dikirim lewat email dan disimpan di database. */
export class WelcomeNotification extends Notification {
  via() {
    return ["mail", "database"] as const;
  }

  toMail(notifiable: Notifiable): MailMessage {
    return {
      to: notifiable.email ?? "",
      subject: "Selamat datang di Horrra",
      html: `<h1>Halo ${notifiable.name ?? "there"}!</h1><p>Akun kamu sudah aktif.</p>`,
    };
  }

  toDatabase(): Record<string, unknown> {
    return { message: "Selamat datang di Horrra", level: "info" };
  }
}
