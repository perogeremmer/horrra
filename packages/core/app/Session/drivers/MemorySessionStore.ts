import type { SessionPayload, SessionStore } from "../types";

interface Entry {
  payload: SessionPayload;
  expiresAt: number;
}

/**
 * In-process memory session driver. Fits tests and `SESSION_DRIVER=memory`;
 * data is lost when the process stops, so do not use it in production.
 */
export class MemorySessionStore implements SessionStore {
  readonly name = "memory";
  readonly #entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  async read(id: string): Promise<SessionPayload | null> {
    const entry = this.#entries.get(id);
    if (!entry) return null;

    if (entry.expiresAt <= this.now()) {
      this.#entries.delete(id);
      return null;
    }

    return entry.payload;
  }

  async write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void> {
    this.#entries.set(id, { payload, expiresAt: expiresAt.getTime() });
  }

  async delete(id: string): Promise<void> {
    this.#entries.delete(id);
  }

  /** Count of active sessions (for tests). */
  get size(): number {
    return this.#entries.size;
  }

  clear(): void {
    this.#entries.clear();
  }
}
