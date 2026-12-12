import type { Row } from "@horrra/core/Database/types";

export type Attributes = Record<string, unknown>;

interface ModelWriter<TRow extends object = Row> {
  create(data: Record<string, unknown>): Promise<TRow>;
}

/**
 * A simple Laravel-style factory.
 *
 *   const user = await users().createOne();
 *   const admin = await users().admin().createOne();
 *   const many = await posts().count(3).create();
 *
 * State (`state`, `count`) sticks to the instance, so always create a new
 * instance per use (`users()` returns a new one).
 */
export abstract class Factory<TRow extends object = Row> {
  abstract readonly model: ModelWriter<TRow>;
  /** Default values; may be async (a password hash, for example). */
  abstract definition(): Attributes | Promise<Attributes>;

  #count = 1;
  #state: Attributes = {};

  state(attributes: Attributes): this {
    this.#state = { ...this.#state, ...attributes };
    return this;
  }

  count(amount: number): this {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new Error(`Invalid factory count: ${amount}`);
    }
    this.#count = amount;
    return this;
  }

  /** definition + state + override merged, without touching the database. */
  async make(overrides: Attributes = {}): Promise<Attributes> {
    const base = await this.definition();
    return resolve({ ...base, ...this.#state, ...overrides });
  }

  /** Create a single row. */
  async createOne(overrides: Attributes = {}): Promise<TRow> {
    const attributes = await this.make(overrides);
    return this.model.create(attributes);
  }

  /** Create `count` rows (1 by default). */
  async create(overrides: Attributes = {}): Promise<TRow[]> {
    const rows: TRow[] = [];
    for (let index = 0; index < this.#count; index += 1) {
      rows.push(await this.createOne(overrides));
    }
    return rows;
  }
}

async function resolve(attributes: Attributes): Promise<Attributes> {
  const entries = await Promise.all(
    Object.entries(attributes).map(async ([key, value]) => [key, await value] as const),
  );
  return Object.fromEntries(entries);
}
