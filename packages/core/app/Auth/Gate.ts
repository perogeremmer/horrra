import type { AuthUser } from "../Http/context";
import { HttpError } from "@horrra/core/Support/HttpError";

/**
 * An ability can depend on the user role, on the object being accessed
 * (for example a single `uploads` row), or on both.
 */
export type AbilityCallback = (
  user: AuthUser,
  ...subject: unknown[]
) => boolean | Promise<boolean>;

/**
 * `before()` runs before any ability. Returning `true` or `false` means that
 * result is used; `undefined` means continue to the ability itself.
 */
export type BeforeCallback = (
  user: AuthUser,
) => boolean | undefined | Promise<boolean | undefined>;

export class UnknownAbilityError extends Error {
  constructor(ability: string) {
    super(`Ability "${ability}" is not registered. Add it via gate.define(...).`);
    this.name = "UnknownAbilityError";
  }
}

/** 403 that carries the ability name in `details`, used by `authorize()`. */
export class AuthorizationError extends HttpError {
  constructor(readonly ability: string, message?: string) {
    super(403, message ?? `Not allowed to perform action "${ability}"`, { ability });
    this.name = "AuthorizationError";
  }
}

/**
 * A small gate in the style of `Illuminate\Auth\Access\Gate`.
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
    if (!ability.trim()) throw new Error("Ability name is required");
    if (this.#abilities.has(ability)) {
      throw new Error(`Ability "${ability}" is already registered`);
    }

    this.#abilities.set(ability, callback);
    return this;
  }

  /** Register the same ability again (used when adding a new rule). */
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
   * Throws `HttpError` 401 when not logged in and `AuthorizationError` (403)
   * when denied, so that `onError` still returns consistent JSON.
   */
  async authorize(
    user: AuthUser | undefined,
    ability: string,
    ...subject: unknown[]
  ): Promise<void> {
    if (!user) {
      throw HttpError.unauthorized(`Login required for action "${ability}"`);
    }

    if (!(await this.allows(user, ability, ...subject))) {
      throw new AuthorizationError(ability);
    }
  }
}
