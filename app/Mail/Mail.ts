import { view, type ViewData } from "../Views/view";
import type { MailDriver, MailMessage } from "./types";

let activeDriver: MailDriver | undefined;

function driver(): MailDriver {
  if (!activeDriver) {
    throw new Error(
      "Mail belum dikonfigurasi. Panggil Mail.use(driver) atau buat app lewat createApp().",
    );
  }
  return activeDriver;
}

function validate(message: MailMessage): MailMessage {
  if (!message.to?.includes("@")) throw new Error(`Alamat email tidak valid: "${message.to}"`);
  if (!message.subject?.trim()) throw new Error("Subject email wajib diisi");
  if (!message.html && !message.text) throw new Error("Email butuh html atau text");

  return message;
}

/**
 * Facade email, analog `Mail::` di Laravel.
 *
 *   Mail.use(new LogMailDriver());          // dipanggil createApp()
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

  /** Render template Eta lalu kirim sebagai HTML. */
  async sendTemplate(
    template: string,
    message: Omit<MailMessage, "html"> & { data?: ViewData },
  ): Promise<void> {
    const html = view(template, { ...(message.data ?? {}), subject: message.subject });

    await Mail.send({ ...message, html });
  },
};
