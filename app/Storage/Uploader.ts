import { randomToken } from "../Support/encoding";
import { detectFileType } from "../Support/fileType";
import { HttpError } from "../Support/HttpError";
import type { UploadedFile } from "../Support/UploadedFile";
import type { StorageDriver, UploadKind } from "./types";

const DIRECTORY_PATTERN = /^[a-z0-9][a-z0-9/_-]*$/i;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_ALLOWED: UploadKind[] = ["image", "pdf"];

export interface UploadPolicy {
  /** Folder dasar di storage (default `uploads`). */
  directory?: string;
  /** Jenis file yang diterima (default: image + pdf). */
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

/** Bersihkan nama asli: buang path, karakter kontrol, dan panjang berlebih. */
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
 * Validasi + simpan file unggahan.
 *
 * Aturan yang ditegakkan:
 * - ukuran tidak nol dan tidak melebihi batas
 * - tipe dideteksi dari magic bytes (header client diabaikan)
 * - hanya jenis yang diizinkan (default: image dan pdf)
 * - nama file dibuat acak, nama asli hanya disimpan sebagai metadata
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
      throw new Error(`Directory upload tidak valid: "${directory}"`);
    }

    if (file.size === 0) {
      throw HttpError.unprocessable("File kosong");
    }

    if (file.size > maxBytes) {
      throw new HttpError(
        413,
        `Ukuran file ${humanSize(file.size)} melebihi batas ${humanSize(maxBytes)}`,
        { maxBytes },
      );
    }

    const bytes = await file.bytes();
    const detected = detectFileType(bytes);

    if (!detected) {
      throw HttpError.unprocessable(
        "Tipe file tidak dikenali. Yang didukung: PNG, JPEG, GIF, WebP, dan PDF.",
        { allowed },
      );
    }

    if (!allowed.includes(detected.kind)) {
      throw new HttpError(415, `Tipe file ${detected.mime} tidak diizinkan`, {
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
