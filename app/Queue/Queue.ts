import type { QueueDriver, QueueEnvelope } from "./types";

let activeDriver: QueueDriver | undefined;

function driver(): QueueDriver {
  if (!activeDriver) {
    throw new Error(
      "Queue belum dikonfigurasi. Panggil Queue.use(driver) atau buat app lewat createApp().",
    );
  }
  return activeDriver;
}

/**
 * Facade queue — analog `Queue::push()` di Laravel.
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
