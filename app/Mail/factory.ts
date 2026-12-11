import type { AppConfig } from "../Support/config";
import { LogMailDriver } from "./drivers/LogMailDriver";
import { ResendMailDriver } from "./drivers/ResendMailDriver";
import type { MailDriver } from "./types";

/**
 * Pilih driver email dari config. `log` aman untuk development (tidak
 * mengirim apa pun), `resend` memakai HTTP API sehingga jalan di Workers.
 */
export function createMailDriver(config: AppConfig): MailDriver {
  if (config.mailDriver === "resend") {
    return new ResendMailDriver({ apiKey: config.resendApiKey, from: config.mailFrom });
  }

  return new LogMailDriver();
}
