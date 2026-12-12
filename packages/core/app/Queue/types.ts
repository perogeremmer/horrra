export interface QueueEnvelope {
  name: string;
  payload: unknown;
  enqueuedAt: string;
}

/** Queue driver contract. */
export interface QueueDriver {
  readonly name: string;
  push(job: string, payload?: unknown): Promise<void>;
}

/** Minimal shape of a Cloudflare Queue producer. */
export interface CloudflareQueueLike {
  send(body: QueueEnvelope): Promise<void>;
}

/** Minimal shape of a Cloudflare Queues message (for the consumer). */
export interface MessageLike<Body = QueueEnvelope> {
  id: string;
  timestamp?: Date;
  body: Body;
  attempts?: number;
  ack(): void;
  retry(): void;
}

export interface MessageBatchLike<Body = QueueEnvelope> {
  queue: string;
  messages: MessageLike<Body>[];
}
