import type { AuthUser } from "../Http/context";
import { HttpError } from "../Support/HttpError";

/**
 * Kemampuan bisa bergantung pada peran user, pada objek yang diakses
 * (misalnya satu baris `uploads`), atau keduanya.
 */
export type AbilityCallback = (
  user: AuthUser,
  ...subject: unknown[]
) => boolean | Promise<boolean>;

/**
 * `before()` dijalankan sebelum ability mana pun. Mengembalikan `true` atau
 * `false` berarti hasilnya dipakai; `undefined` berarti lanjut ke ability.
 */
export type BeforeCallback = (
  user: AuthUser,
) => boolean | undefined | Promise<boolean | undefined>;

export class UnknownAbilityError extends Error {
  constructor(ability: string) {
    super(`Ability "${ability}" tidak terdaftar. Tambahkan lewat gate.define(...).`);
    this.name = "UnknownAbilityError";
  }
}

/** 403 dengan nama ability di `details`, dipakai `authorize()`. */
export class AuthorizationError extends HttpError {
  constructor(readonly ability: string, message?: string) {
    super(403, message ?? `Tidak punya izin untuk aksi "${ability}"`, { ability });
    this.name = "AuthorizationError";
  }
}

/**
 * Gate kecil ala `Illuminate\Auth\Access\Gate`.
 *
 *   gate.define("admin", (user) => user.role === "admin");
 *   gate.define("upload.delete", (user, upload) => isOwner(user, upload));
 *
 *   await gate.authorize(user, "upload.delete", uploadRow);
 */
export class Gate {
  readonly #abilities = new Map<string, AbilityCallback>();
  readonly #before: BeforeCallback[] = [];

  define(ability: string, callback: AbilityCallback): this {
    if (!ability.trim()) throw new Error("Nama ability wajib diisi");
    if (this.#abilities.has(ability)) {
      throw new Error(`Ability "${ability}" sudah terdaftar`);
    }

    this.#abilities.set(ability, callback);
    return this;
  }

  /** Daftarkan ulang ability yang sama (dipakai saat menambah aturan baru). */
  override(ability: string, callback: AbilityCallback): this {
    this.#abilities.set(ability, callback);
    return this;
  }

  before(callback: BeforeCallback): this {
    this.#before.push(callback);
    return this;
  }

  has(ability: string): boolean {
    return this.#abilities.has(ability);
  }

  abilities(): string[] {
    return [...this.#abilities.keys()].sort();
  }

  async allows(user: AuthUser, ability: string, ...subject: unknown[]): Promise<boolean> {
    const callback = this.#abilities.get(ability);
    if (!callback) throw new UnknownAbilityError(ability);

    for (const before of this.#before) {
      const result = await before(user);
      if (result !== undefined) return result;
    }

    return Boolean(await callback(user, ...subject));
  }

  async denies(user: AuthUser, ability: string, ...subject: unknown[]): Promise<boolean> {
    return !(await this.allows(user, ability, ...subject));
  }

  /**
   * Lempar `HttpError` 401 bila belum login dan `AuthorizationError` (403)
   * bila ditolak, sehingga `onError` tetap mengeluarkan JSON yang konsisten.
   */
  async authorize(
    user: AuthUser | undefined,
    ability: string,
    ...subject: unknown[]
  ): Promise<void> {
    if (!user) {
      throw HttpError.unauthorized(`Butuh login untuk aksi "${ability}"`);
    }

    if (!(await this.allows(user, ability, ...subject))) {
      throw new AuthorizationError(ability);
    }
  }
}
