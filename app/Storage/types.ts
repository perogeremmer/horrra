/**
 * File storage contract (the analogue of `Storage` + disks in Laravel).
 *
 * The application only depends on this interface, so:
 * - Bun dev/test   -> LocalStorageDriver (filesystem)
 * - Cloudflare     -> R2StorageDriver (R2 bucket)
 * - fast tests     -> MemoryStorageDriver
 */

/** File kinds that can be uploaded. */
export type UploadKind = "image" | "pdf";

export interface StorageOptions {
  contentType?: string;
}

export interface StoredObject {
  path: string;
  size: number;
  contentType?: string;
}

export interface StorageObject {
  bytes: Uint8Array<ArrayBuffer>;
  size: number;
  contentType?: string;
}

export interface StorageDriver {
  readonly name: string;
  put(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    options?: StorageOptions,
  ): Promise<StoredObject>;
  get(path: string): Promise<StorageObject | null>;
  delete(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9/_.-]*$/;

/**
 * Object path validation: relative, no `..`, no backslash, no leading `/`.
 * Every driver uses this so there is no path traversal outside the disk.
 */
export function assertStoragePath(path: string): string {
  const normalized = path.trim();

  if (!normalized || !SAFE_PATH.test(normalized) || normalized.includes("..")) {
    throw new Error(`Invalid storage path: "${path}"`);
  }

  return normalized;
}
