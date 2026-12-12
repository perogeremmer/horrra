import type { MailMessage } from "@horrra/core/Mail/types";
import { Notification, type Notifiable } from "@horrra/core/Notifications/Notification";

/** Example notification: sent by email and stored in the database. */
export class WelcomeNotification extends Notification {
  via() {
    return ["mail", "database"] as const;
  }

  toMail(notifiable: Notifiable): MailMessage {
    return {
      to: notifiable.email ?? "",
      subject: "Welcome to Horrra",
      html: `<h1>Hello ${notifiable.name ?? "there"}!</h1><p>Your account is now active.</p>`,
    };
  }

  toDatabase(): Record<string, unknown> {
    return { message: "Welcome to Horrra", level: "info" };
  }
}
