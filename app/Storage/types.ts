/**
 * Kontrak storage file (analog `Storage` + disk di Laravel).
 *
 * Aplikasi hanya bergantung pada interface ini, sehingga:
 * - Bun dev/test   -> LocalStorageDriver (filesystem)
 * - Cloudflare     -> R2StorageDriver (R2 bucket)
 * - test cepat     -> MemoryStorageDriver
 */

/** Jenis file yang boleh diunggah. */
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
 * Validasi path objek: relatif, tanpa `..`, tanpa backslash, tanpa awalan `/`.
 * Semua driver memakai ini supaya tidak ada path traversal ke luar disk.
 */
export function assertStoragePath(path: string): string {
  const normalized = path.trim();

  if (!normalized || !SAFE_PATH.test(normalized) || normalized.includes("..")) {
    throw new Error(`Path storage tidak valid: "${path}"`);
  }

  return normalized;
}
