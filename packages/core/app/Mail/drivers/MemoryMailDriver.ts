import type { MailDriver, MailMessage } from "../types";

/**
 * Mail driver for tests: stores messages in memory so they can be inspected
 * without a network.
 */
export class MemoryMailDriver implements MailDriver {
  readonly name = "memory";
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }

  last(): MailMessage | undefined {
    return this.sent.at(-1);
  }

  clear(): void {
    this.sent.length = 0;
  }
}
