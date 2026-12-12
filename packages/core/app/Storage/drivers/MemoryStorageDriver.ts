import {
  assertStoragePath,
  type StorageDriver,
  type StorageObject,
  type StorageOptions,
  type StoredObject,
} from "@horrra/core/Storage/types";

interface Entry {
  bytes: Uint8Array<ArrayBuffer>;
  contentType?: string;
}

/**
 * In-memory storage: for tests and as a fallback when no storage binding is
 * available (for example `wrangler dev` without an R2 bucket). Data is lost when the process stops.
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

  /** Count of stored objects (for tests). */
  get size(): number {
    return this.#entries.size;
  }
}
