export interface QueueEnvelope {
  name: string;
  payload: unknown;
  enqueuedAt: string;
}

/** Kontrak driver queue. */
export interface QueueDriver {
  readonly name: string;
  push(job: string, payload?: unknown): Promise<void>;
}

/** Bentuk minimal Cloudflare Queue producer. */
export interface CloudflareQueueLike {
  send(body: QueueEnvelope): Promise<void>;
}

/** Bentuk minimal message Cloudflare Queues (untuk consumer). */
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
