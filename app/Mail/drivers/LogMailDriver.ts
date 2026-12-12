import { Log } from "@horrra/core/Support/logger";
import type { MailDriver, MailMessage } from "../types";

/**
 * Default driver during development: messages are printed to the log, not sent.
 * Safe to use on both Workers and Bun.
 */
export class LogMailDriver implements MailDriver {
  readonly name = "log";

  async send(message: MailMessage): Promise<void> {
    Log.info("email not sent (log driver)", {
      to: message.to,
      subject: message.subject,
    });
  }
}
