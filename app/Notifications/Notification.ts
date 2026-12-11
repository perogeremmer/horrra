import type { MailMessage } from "../Mail/types";

/** Minimal data for a notification recipient (a user, or anything with an email). */
export interface Notifiable {
  id: number | string;
  email?: string | null;
  name?: string | null;
}

export type NotificationChannel = "mail" | "database";

/**
 * Laravel style notifications: a single class decides the channels and the content.
 *
 *   class WelcomeNotification extends Notification {
 *     via() { return ["mail", "database"] as const; }
 *     toMail(user: Notifiable): MailMessage { ... }
 *     toDatabase(): Record<string, unknown> { ... }
 *   }
 */
export abstract class Notification {
  /** Type name stored in the database, defaults to the class name. */
  get type(): string {
    return this.constructor.name;
  }

  abstract via(): readonly NotificationChannel[];

  toMail?(notifiable: Notifiable): MailMessage;

  toDatabase?(notifiable: Notifiable): Record<string, unknown>;
}
