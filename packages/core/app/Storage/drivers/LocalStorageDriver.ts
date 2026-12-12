import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  assertStoragePath,
  type StorageDriver,
  type StorageObject,
  type StorageOptions,
  type StoredObject,
} from "@horrra/core/Storage/types";

/**
 * Filesystem storage (Bun only, for example `storage/app/uploads`).
 * Every path is validated so it cannot escape the root directory.
 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = "local";

  constructor(private readonly root: string) {}

  #resolve(path: string): string {
    return join(this.root, assertStoragePath(path));
  }

  async put(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    options: StorageOptions = {},
  ): Promise<StoredObject> {
    const file = this.#resolve(path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);

    return { path, size: bytes.byteLength, contentType: options.contentType };
  }

  async get(path: string): Promise<StorageObject | null> {
    const file = this.#resolve(path);

    try {
      const bytes = new Uint8Array(await readFile(file));
      return { bytes, size: bytes.byteLength };
    } catch {
      return null;
    }
  }

  async delete(path: string): Promise<void> {
    const file = this.#resolve(path);

    try {
      await unlink(file);
    } catch {
      // the file is already gone
    }
  }

  async exists(path: string): Promise<boolean> {
    const file = this.#resolve(path);

    try {
      await stat(file);
      return true;
    } catch {
      return false;
    }
  }
}
