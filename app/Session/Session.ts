import { randomToken } from "../Support/encoding";
import { isSessionId, type SessionPayload, type SessionStore } from "./types";

export interface SessionStartOptions {
  /** Id dari cookie. Bila tidak valid atau kedaluwarsa, session baru dibuat. */
  id?: string | null;
  ttlSeconds?: number;
  /** Hook waktu untuk test. */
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
 * Session dengan cookie opaque: cookie hanya berisi id, data ada di store.
 *
 * API sengaja mirip Laravel:
 *   session.get("user_id")
 *   session.set("cart", [...])
 *   session.flash("status", "Tersimpan")   // hanya untuk request berikutnya
 *   session.regenerate()                    // dipanggil setelah login
 *   session.invalidate()                    // logout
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

  /** Muat session dari store (satu kali baca), atau siapkan session baru. */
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

    // Flash yang termuat hanya hidup untuk request ini: tandai kotor supaya
    // di akhir request store ditulis ulang tanpa flash lama (kecuali reflash).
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

  /** Data session (flash di-merge, data utama menang). */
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

  /** Ambil nilai lalu hapus dari session. */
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

  /** Nilai hanya tersedia untuk request ini dan request berikutnya. */
  flash(key: string, value: unknown): this {
    this.#nextFlash[key] = value;
    this.#dirty = true;
    return this;
  }

  /** Perpanjang umur flash yang sedang aktif satu request lagi. */
  reflash(): this {
    this.#nextFlash = { ...this.#flash, ...this.#nextFlash };
    this.#dirty = true;
    return this;
  }

  /** Hapus seluruh isi, id tetap. */
  clear(): this {
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    this.#dirty = true;
    return this;
  }

  /** Id baru untuk mencegah session fixation (dipanggil setelah login). */
  regenerate(): this {
    this.#previousId = this.#id;
    this.#id = randomToken(32);
    this.#dirty = true;
    this.#regenerated = true;
    return this;
  }

  /** Kosongkan data + id baru (logout). */
  invalidate(): this {
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    this.regenerate();
    return this;
  }

  /** Tandai session dihapus dari store. */
  destroy(): this {
    this.#destroyed = true;
    this.#dirty = true;
    this.#data = {};
    this.#flash = {};
    this.#nextFlash = {};
    return this;
  }

  /** Simpan ke store bila ada perubahan. Aman dipanggil berkali-kali. */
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

    // Id lama hanya dihapus setelah data baru tersimpan.
    if (this.#previousId) await this.store.delete(this.#previousId);

    this.#previousId = undefined;
    this.#flash = this.#nextFlash;
    this.#nextFlash = {};
    this.#dirty = false;
    this.#regenerated = false;
    this.#existing = true;
  }
}
