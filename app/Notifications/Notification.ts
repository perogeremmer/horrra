import type { MailMessage } from "../Mail/types";

/** Data minimal penerima notifikasi (user, atau apa pun yang punya email). */
export interface Notifiable {
  id: number | string;
  email?: string | null;
  name?: string | null;
}

export type NotificationChannel = "mail" | "database";

/**
 * Notifikasi ala Laravel: satu kelas menentukan channel dan isinya.
 *
 *   class WelcomeNotification extends Notification {
 *     via() { return ["mail", "database"] as const; }
 *     toMail(user: Notifiable): MailMessage { ... }
 *     toDatabase(): Record<string, unknown> { ... }
 *   }
 */
export abstract class Notification {
  /** Nama tipe yang disimpan di database, default nama kelas. */
  get type(): string {
    return this.constructor.name;
  }

  abstract via(): readonly NotificationChannel[];

  toMail?(notifiable: Notifiable): MailMessage;

  toDatabase?(notifiable: Notifiable): Record<string, unknown>;
}
