import { Log } from "../../Support/logger";
import type { MailDriver, MailMessage } from "../types";

/**
 * Driver default saat development: pesan dicetak ke log, tidak dikirim.
 * Aman dipakai di Workers maupun Bun.
 */
export class LogMailDriver implements MailDriver {
  readonly name = "log";

  async send(message: MailMessage): Promise<void> {
    Log.info("email tidak dikirim (driver log)", {
      to: message.to,
      subject: message.subject,
    });
  }
}
