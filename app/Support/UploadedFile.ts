import { HttpError } from "./HttpError";
import type { AppContext } from "../Http/context";

/**
 * Wrapper file dari `multipart/form-data` (Web API `File`, tersedia di Bun
 * maupun Workers). Nama/tipe dari client tidak dipercaya; isi file selalu
 * dideteksi ulang lewat magic bytes sebelum disimpan.
 */
export class UploadedFile {
  constructor(readonly file: File) {}

  static async fromRequest(c: AppContext, field = "file"): Promise<UploadedFile> {
    let form: FormData;

    try {
      form = await c.req.formData();
    } catch {
      throw HttpError.unprocessable(
        "Request harus multipart/form-data dengan file di field tersebut",
      );
    }

    const value = form.get(field);

    if (value === null || typeof value === "string") {
      throw HttpError.unprocessable(`File "${field}" wajib diunggah`, { field });
    }

    return new UploadedFile(value);
  }

  get name(): string {
    return this.file.name || "file";
  }

  get size(): number {
    return this.file.size;
  }

  /** Tipe yang diklaim client. Hanya untuk log, jangan untuk validasi. */
  get declaredType(): string {
    return this.file.type;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    return new Uint8Array(await this.file.arrayBuffer());
  }
}
