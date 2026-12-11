import {
  assertStoragePath,
  type StorageDriver,
  type StorageObject,
  type StorageOptions,
  type StoredObject,
} from "../types";

/** Bentuk minimal objek R2 yang kita pakai. */
export interface R2ObjectBodyLike {
  body?: ReadableStream;
  size?: number;
  httpMetadata?: { contentType?: string };
  arrayBuffer?(): Promise<ArrayBuffer>;
}

/** Bentuk minimal `R2Bucket` (Cloudflare). */
export interface R2BucketLike {
  put(
    key: string,
    value: Uint8Array | ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
  head(key: string): Promise<unknown | null>;
}

/**
 * Storage di Cloudflare R2.
 * Metadata `contentType` disimpan di R2 (httpMetadata), jadi bisa dipakai
 * langsung sebagai header saat file disajikan.
 */
export class R2StorageDriver implements StorageDriver {
  readonly name = "r2";

  constructor(private readonly bucket: R2BucketLike) {}

  async put(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    options: StorageOptions = {},
  ): Promise<StoredObject> {
    const key = assertStoragePath(path);
    await this.bucket.put(key, bytes, {
      httpMetadata: options.contentType ? { contentType: options.contentType } : undefined,
    });

    return { path: key, size: bytes.byteLength, contentType: options.contentType };
  }

  async get(path: string): Promise<StorageObject | null> {
    const object = await this.bucket.get(assertStoragePath(path));
    if (!object) return null;

    const buffer = object.arrayBuffer
      ? await object.arrayBuffer()
      : await new Response(object.body).arrayBuffer();
    const bytes = new Uint8Array(buffer);

    return {
      bytes,
      size: object.size ?? bytes.byteLength,
      contentType: object.httpMetadata?.contentType,
    };
  }

  async delete(path: string): Promise<void> {
    await this.bucket.delete(assertStoragePath(path));
  }

  async exists(path: string): Promise<boolean> {
    return (await this.bucket.head(assertStoragePath(path))) !== null;
  }
}
