import type { AppConfig } from "@horrra/core/Support/config";
import { LogMailDriver } from "./drivers/LogMailDriver";
import { ResendMailDriver } from "./drivers/ResendMailDriver";
import type { MailDriver } from "./types";

/**
 * Pick the mail driver from config. `log` is safe for development (it sends
 * nothing), `resend` uses the HTTP API so it runs on Workers.
 */
export function createMailDriver(config: AppConfig): MailDriver {
  if (config.mailDriver === "resend") {
    return new ResendMailDriver({ apiKey: config.resendApiKey, from: config.mailFrom });
  }

  return new LogMailDriver();
}
