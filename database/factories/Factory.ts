import type { Row } from "../../app/Database/types";

export type Attributes = Record<string, unknown>;

interface ModelWriter {
  create<T extends Row = Row>(data: Record<string, unknown>): Promise<T>;
}

/**
 * Factory sederhana ala Laravel.
 *
 *   const user = await users().createOne();
 *   const admin = await users().admin().createOne();
 *   const many = await posts().count(3).create();
 *
 * State (`state`, `count`) menempel pada instance, jadi selalu buat instance
 * baru per pemakaian (`users()` mengembalikan instance baru).
 */
export abstract class Factory<TRow extends Row = Row> {
  abstract readonly model: ModelWriter;
  /** Nilai default; boleh async (misalnya hash password). */
  abstract definition(): Attributes | Promise<Attributes>;

  #count = 1;
  #state: Attributes = {};

  state(attributes: Attributes): this {
    this.#state = { ...this.#state, ...attributes };
    return this;
  }

  count(amount: number): this {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new Error(`Jumlah factory tidak valid: ${amount}`);
    }
    this.#count = amount;
    return this;
  }

  /** Gabungan definition + state + override, tanpa menyentuh database. */
  async make(overrides: Attributes = {}): Promise<Attributes> {
    const base = await this.definition();
    return resolve({ ...base, ...this.#state, ...overrides });
  }

  /** Buat satu baris. */
  async createOne(overrides: Attributes = {}): Promise<TRow> {
    const attributes = await this.make(overrides);
    return this.model.create<TRow>(attributes);
  }

  /** Buat `count` baris (default 1). */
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
