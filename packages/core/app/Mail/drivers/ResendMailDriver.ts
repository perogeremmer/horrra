import type { MailDriver, MailMessage } from "../types";

export interface ResendOptions {
  apiKey: string;
  from: string;
  /** For tests. */
  fetchImpl?: typeof fetch;
  endpoint?: string;
}

interface ResendResponse {
  id?: string;
  message?: string;
}

/**
 * Mail driver over the Resend HTTP API (fetch), so it runs on Bun and Workers
 * without a TCP connection.
 */
export class ResendMailDriver implements MailDriver {
  readonly name = "resend";
  readonly #options: ResendOptions;

  constructor(options: ResendOptions) {
    if (!options.apiKey) throw new Error("RESEND_API_KEY is required for the resend driver");
    this.#options = options;
  }

  async send(message: MailMessage): Promise<void> {
    const doFetch = this.#options.fetchImpl ?? fetch;
    const response = await doFetch(this.#options.endpoint ?? "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.#options.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: message.from ?? this.#options.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        reply_to: message.replyTo,
      }),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ResendResponse;
      throw new Error(
        `Resend failed (${response.status}): ${payload.message ?? (await response.text().catch(() => ""))}`,
      );
    }
  }
}
