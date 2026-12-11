import type { MailDriver, MailMessage } from "../types";

/**
 * Driver default saat development: pesan dicetak ke log, tidak dikirim.
 * Aman dipakai di Workers maupun Bun.
 */
export class LogMailDriver implements MailDriver {
  readonly name = "log";

  async send(message: MailMessage): Promise<void> {
    console.log(
      `[mail] to=${message.to} subject="${message.subject}" (driver log, tidak dikirim)`,
    );
  }
}
