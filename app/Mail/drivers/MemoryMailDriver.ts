import type { MailDriver, MailMessage } from "../types";

/**
 * Driver email untuk test: menyimpan pesan di memori sehingga bisa diperiksa
 * tanpa jaringan.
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
