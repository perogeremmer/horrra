import { HttpError } from "./HttpError";

/**
 * The only thing this class needs from a Hono context. Keeping it structural
 * means the framework does not import the application's context type.
 */
export interface UploadContext {
  req: { formData(): Promise<FormData> };
}

/**
 * Wrapper around a `multipart/form-data` file (Web API `File`, available in
 * Bun and Workers). The name/type sent by the client is not trusted; the file
 * content is always re-detected through magic bytes before storing.
 */
export class UploadedFile {
  constructor(readonly file: File) {}

  static async fromRequest(c: UploadContext, field = "file"): Promise<UploadedFile> {
    let form: FormData;

    try {
      form = await c.req.formData();
    } catch {
      throw HttpError.unprocessable(
        "Request must be multipart/form-data with the file in that field",
      );
    }

    const value = form.get(field);

    if (value === null || typeof value === "string") {
      throw HttpError.unprocessable(`File "${field}" is required`, { field });
    }

    return new UploadedFile(value);
  }

  get name(): string {
    return this.file.name || "file";
  }

  get size(): number {
    return this.file.size;
  }

  /** Type claimed by the client. For logging only, never for validation. */
  get declaredType(): string {
    return this.file.type;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    return new Uint8Array(await this.file.arrayBuffer());
  }
}
