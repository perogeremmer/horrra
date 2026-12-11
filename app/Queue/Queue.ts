import type { QueueDriver, QueueEnvelope } from "./types";

let activeDriver: QueueDriver | undefined;

function driver(): QueueDriver {
  if (!activeDriver) {
    throw new Error(
      "Queue is not configured. Call Queue.use(driver) or create the app via createApp().",
    );
  }
  return activeDriver;
}

/**
 * Queue facade: the analogue of `Queue::push()` in Laravel.
 *
 *   await Queue.dispatch("send-welcome-email", { email: "a@b.c" });
 */
export const Queue = {
  use(next: QueueDriver): void {
    activeDriver = next;
  },

  get driver(): QueueDriver {
    return driver();
  },

  async dispatch(job: string, payload: unknown = {}): Promise<void> {
    await driver().push(job, payload);
  },

  /** Alias. */
  async push(job: string, payload: unknown = {}): Promise<void> {
    await driver().push(job, payload);
  },
};

export type { QueueDriver, QueueEnvelope };
