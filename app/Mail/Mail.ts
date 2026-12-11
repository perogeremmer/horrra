import { view, type ViewData } from "../Views/view";
import type { MailDriver, MailMessage } from "./types";

let activeDriver: MailDriver | undefined;

function driver(): MailDriver {
  if (!activeDriver) {
    throw new Error(
      "Mail is not configured. Call Mail.use(driver) or create the app via createApp().",
    );
  }
  return activeDriver;
}

function validate(message: MailMessage): MailMessage {
  if (!message.to?.includes("@")) throw new Error(`Invalid email address: "${message.to}"`);
  if (!message.subject?.trim()) throw new Error("Email subject is required");
  if (!message.html && !message.text) throw new Error("Email needs html or text");

  return message;
}

/**
 * Mail facade, the analogue of `Mail::` in Laravel.
 *
 *   Mail.use(new LogMailDriver());          // called by createApp()
 *   await Mail.send({ to, subject, html });
 *   await Mail.sendTemplate("emails/welcome.eta", { to, subject, data: { name } });
 */
export const Mail = {
  use(next: MailDriver): void {
    activeDriver = next;
  },

  get driver(): MailDriver {
    return driver();
  },

  async send(message: MailMessage): Promise<void> {
    await driver().send(validate(message));
  },

  /** Render an Eta template and send it as HTML. */
  async sendTemplate(
    template: string,
    message: Omit<MailMessage, "html"> & { data?: ViewData },
  ): Promise<void> {
    const html = view(template, { ...(message.data ?? {}), subject: message.subject });

    await Mail.send({ ...message, html });
  },
};
