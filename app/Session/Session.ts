import { randomToken } from "@horrra/core/Support/encoding";
import { isSessionId, type SessionPayload, type SessionStore } from "./types";

export interface SessionStartOptions {
  /** Id from the cookie. When it is invalid or expired, a new session is created. */
  id?: string | null;
  ttlSeconds?: number;
  /** Time hook for tests. */
  now?: () => number;
}

export interface SessionStartResult {
  session: Session;
  existing: boolean;
}

const DEFAULT_TTL_SECONDS = 7200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Session with an opaque cookie: the cookie only holds an id, the data lives in the store.
 *
 * The API intentionally mirrors Laravel:
 *   session.get("user_id")
 *   session.set("cart", [...])
 *   session.flash("status", "Saved")      // only for the next request
 *   session.regenerate()                  // called after login
 *   session.invalidate()                  // logout
 */
export class Session {
  #id: string;
  #previousId: string | undefined;
  #data: Record<string, unknown> = {};
  #flash: Record<string, unknown> = {};
  #nextFlash: Record<string, unknown> = {};
  #dirty = false;
  #destroyed = false;
  #regenerated = false;
  #existing = false;

  private constructor(
    private readonly store: SessionStore,
    private readonly ttlSeconds: number,
    private readonly now: () => number,
  ) {
    this.#id = randomToken(32);
  }

  /** Load the session from the store (a single read), or prepare a new session. */
  static async start(
    store: SessionStore,
    options: SessionStartOptions = {},
  ): Promise<SessionStartResult> {
    const session = new Session(
      store,
      options.ttlSeconds ?? DEFAULT_TTL_SECONDS,
      options.now ?? Date.now,
    );

    const id = options.id ?? undefined;
    if (!isSessionId(id)) return { session, existing: false };

    const payload = await store.read(id);
    if (!payload) return { session, existing: false };

    session.#id = id;
    session.#existing = true;
    session.#hydrate(payload);

    return { session, existing: true };
  }

  #hydrate(payload: SessionPayload): void {
    this.#data = isRecord(payload.data) ? { ...payload.data } : {};
    this.#flash = isRecord(payload.flash) ? { ...payload.flash } : {};

    // Flash loaded here lives only for this request: mark the session dirty so
    // the store is rewritten at the end of the request without the old flash (unless reflashed).
    if (Object.keys(this.#flash).length > 0) this.#dirty = true;
  }

  getId(): string {
    return this.#id;
  }

  isExisting(): boolean {
    return this.#existing;
  }

  isDirty(): boolean {
    return this.#dirty;
  }

  wasRegenerated(): boolean {
    return this.#regenerated;
  }

  isDestroyed(): boolean {
    return this.#destroyed;
  }

  /** Session data (flash merged in, primary data wins). */
  all(): Record<string, unknown> {
    return { ...this.#flash, ...this.#data };
  }

  get<T = unknown>(key: string, fallback: T | null = null): T | null {
    if (key in this.#data) return this.#data[key] as T;
    if (key in this.#nextFlash) return this.#nextFlash[key] as T;
    if (key in this.#flash) return this.#flash[key] as T;
    return fallback;
  }

  has(key: string): boolean {
    return key in this.#data || key in this.#nextFlash || key in this.#flash;
  }

  set(key: string, value: unknown): this {
    this.#data[key] = value;
    this.#dirty = true;
    return this;
  }

  put(key: string, value: unknown): this {
    return this.set(key, value);
  }

  forget(key: string): this {
    const existed = key in this.#data || key in this.#nextFlash || key in this.#flash;
    delete this.#data[key];
    delete this.#nextFlash[key];
    delete this.#flash[key];
    if (existed) this.#dirty = true;
    return this;
  }

  /** Fetch a value and then remove it from the session. */
  pull<T = unknown>(key: string, fallback: T | null = null): T | null {
    const value = this.get<T>(key, fallback);
    this.forget(key);
    return value;
  }

  increment(key: string, amount = 1): number {
    const current = Number(this.get(key, 0) ?? 0);
    const next = (Number.isFinite(current) ? current : 0) + amount;
    this.set(key, next);
    return next;
  }

  /** The value is available only for this request and the next one. */
  flash(key: string, value: unknown): this {
    this.#nextFlash[key] = value;
    this.#dirty = true;
    return this;
  }

  /** Keep the currently active flash alive for one more request. */
  reflash(): this {
    this.#nextFlash = { ...this.#flash, ...this.#nextFlash };
    this.#dirty = true;
    return this;
  }

  /** Remove all contents, keeping the id. */
  clear(): this {
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    this.#dirty = true;
    return this;
  }

  /** New id to prevent session fixation (called after login). */
  regenerate(): this {
    this.#previousId = this.#id;
    this.#id = randomToken(32);
    this.#dirty = true;
    this.#regenerated = true;
    return this;
  }

  /** Clear the data and set a new id (logout). */
  invalidate(): this {
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    this.regenerate();
    return this;
  }

  /**
   * Extend the session without changing its contents.
   *
   * Sliding expiration uses this on every request from an existing session, so
   * an active user is not logged out mid work.
   */
  touch(): this {
    this.#dirty = true;
    return this;
  }

  /** Mark the session as removed from the store. */
  destroy(): this {
    this.#destroyed = true;
    this.#dirty = true;
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    return this;
  }

  /** Save to the store when something changed. Safe to call many times. */
  async save(): Promise<void> {
    if (this.#destroyed) {
      if (this.#previousId) await this.store.delete(this.#previousId);
      await this.store.delete(this.#id);
      this.#previousId = undefined;
      this.#dirty = false;
      return;
    }

    if (!this.#dirty) return;

    const expiresAt = new Date(this.now() + this.ttlSeconds * 1000);
    await this.store.write(this.#id, { data: this.#data, flash: this.#nextFlash }, expiresAt);

    // The old id is only deleted after the new data is stored.
    if (this.#previousId) await this.store.delete(this.#previousId);

    this.#previousId = undefined;
    this.#flash = this.#nextFlash;
    this.#nextFlash = {};
    this.#dirty = false;
    this.#regenerated = false;
    this.#existing = true;
  }
}
