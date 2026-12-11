import {
  assertStoragePath,
  type StorageDriver,
  type StorageObject,
  type StorageOptions,
  type StoredObject,
} from "../types";

interface Entry {
  bytes: Uint8Array<ArrayBuffer>;
  contentType?: string;
}

/**
 * Storage di memori: untuk test dan fallback saat binding storage tidak ada
 * (misalnya `wrangler dev` tanpa bucket R2). Data hilang saat proses berhenti.
 */
export class MemoryStorageDriver implements StorageDriver {
  readonly name = "memory";
  readonly #entries = new Map<string, Entry>();

  async put(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    options: StorageOptions = {},
  ): Promise<StoredObject> {
    const safe = assertStoragePath(path);
    this.#entries.set(safe, { bytes, contentType: options.contentType });
    return { path: safe, size: bytes.byteLength, contentType: options.contentType };
  }

  async get(path: string): Promise<StorageObject | null> {
    const entry = this.#entries.get(assertStoragePath(path));
    if (!entry) return null;

    return { bytes: entry.bytes, size: entry.bytes.byteLength, contentType: entry.contentType };
  }

  async delete(path: string): Promise<void> {
    this.#entries.delete(assertStoragePath(path));
  }

  async exists(path: string): Promise<boolean> {
    return this.#entries.has(assertStoragePath(path));
  }

  /** Jumlah objek tersimpan (untuk test). */
  get size(): number {
    return this.#entries.size;
  }
}
