import { randomToken } from "@horrra/core/Support/encoding";
import { detectFileType } from "@horrra/core/Support/fileType";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { UploadedFile } from "@horrra/core/Support/UploadedFile";
import type { StorageDriver, UploadKind } from "@horrra/core/Storage/types";

const DIRECTORY_PATTERN = /^[a-z0-9][a-z0-9/_-]*$/i;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_ALLOWED: UploadKind[] = ["image", "pdf"];

export interface UploadPolicy {
  /** Base folder in storage (default `uploads`). */
  directory?: string;
  /** Accepted file kinds (default: image + pdf). */
  allowed?: UploadKind[];
  maxBytes?: number;
}

export interface StoredUpload {
  path: string;
  mime: string;
  size: number;
  kind: UploadKind;
  originalName: string;
}

/** Clean an original name: strip paths, control characters, and excess length. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  return (cleaned || "file").slice(0, 120);
}

function humanSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/**
 * Validate an uploaded file and store it.
 *
 * Rules enforced:
 * - size is not zero and does not exceed the limit
 * - the type is detected from magic bytes (the client header is ignored)
 * - only the allowed kinds pass (default: image and pdf)
 * - the stored file name is random, the original name is only kept as metadata
 */
export class Uploader {
  constructor(
    private readonly storage: StorageDriver,
    private readonly defaults: UploadPolicy = {},
  ) {}

  async store(file: UploadedFile, policy: UploadPolicy = {}): Promise<StoredUpload> {
    const directory = policy.directory ?? this.defaults.directory ?? "uploads";
    const allowed = policy.allowed ?? this.defaults.allowed ?? DEFAULT_ALLOWED;
    const maxBytes = policy.maxBytes ?? this.defaults.maxBytes ?? DEFAULT_MAX_BYTES;

    if (!DIRECTORY_PATTERN.test(directory) || directory.includes("..")) {
      throw new Error(`Invalid upload directory: "${directory}"`);
    }

    if (file.size === 0) {
      throw HttpError.unprocessable("File is empty");
    }

    if (file.size > maxBytes) {
      throw new HttpError(
        413,
        `File size ${humanSize(file.size)} exceeds the limit of ${humanSize(maxBytes)}`,
        { maxBytes },
      );
    }

    const bytes = await file.bytes();
    const detected = detectFileType(bytes);

    if (!detected) {
      throw HttpError.unprocessable(
        "Unrecognized file type. Supported types: PNG, JPEG, GIF, WebP, and PDF.",
        { allowed },
      );
    }

    if (!allowed.includes(detected.kind)) {
      throw new HttpError(415, `File type ${detected.mime} is not allowed`, {
        allowed,
        detected: detected.mime,
      });
    }

    const now = new Date();
    const month = String(now.getUTCMonth() + 1).padStart(2, "0");
    const path = `${directory}/${now.getUTCFullYear()}/${month}/${randomToken(16)}.${detected.extension}`;

    await this.storage.put(path, bytes, { contentType: detected.mime });

    return {
      path,
      mime: detected.mime,
      size: bytes.byteLength,
      kind: detected.kind,
      originalName: sanitizeFileName(file.name),
    };
  }
}
