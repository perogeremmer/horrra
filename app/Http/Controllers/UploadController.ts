import { Controller } from "./Controller";
import { Database } from "@horrra/core/Database/Database";
import { HttpError } from "@horrra/core/Support/HttpError";
import { UploadedFile } from "@horrra/core/Support/UploadedFile";
import { Upload, type UploadRow } from "../../Models/Upload";
import { route } from "@horrra/core/Http/Router";
import { paginationRequest } from "@horrra/core/Http/requests";
import { Uploader, sanitizeFileName } from "@horrra/core/Storage/Uploader";
import type { AuthUser, AppContext } from "@horrra/core/Http/context";

function toPublic(row: UploadRow) {
  return { ...row, url: route("api.uploads.show", { id: row.id }) };
}

/**
 * File upload (image + PDF) with magic byte validation and storage
 * through a `StorageDriver` (local on Bun, R2 on Workers).
 */
export class UploadController extends Controller {
  #uploader(): Uploader {
    const { config, storage } = this.container;
    return new Uploader(storage, {
      directory: "uploads",
      allowed: config.uploadAllowed,
      maxBytes: config.uploadMaxBytes,
    });
  }

  #user(c: AppContext): AuthUser {
    const user = c.get("user");
    if (!user) throw HttpError.unauthorized("Not logged in");
    return user;
  }

  /** POST /api/uploads (multipart, field `file`) */
  store = async (c: AppContext) => {
    const user = this.#user(c);
    const file = await UploadedFile.fromRequest(c, "file");
    const stored = await this.#uploader().store(file);

    try {
      const row = await Upload.create({
        user_id: Number(user.id),
        path: stored.path,
        original_name: stored.originalName,
        mime: stored.mime,
        size: stored.size,
      });

      return c.json({ data: toPublic(row) }, 201);
    } catch (error) {
      // Do not leave an orphan file behind when the database insert fails.
      await this.container.storage.delete(stored.path);
      throw error;
    }
  };

  /** GET /api/uploads */
  index = async (c: AppContext) => {
    const user = this.#user(c);
    const { page, per_page: perPage } = await paginationRequest.validateQuery(c);
    const offset = (page - 1) * perPage;

    const rows = await Database.raw<UploadRow>(
      "SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      [Number(user.id), perPage, offset],
    );
    const totalRow = await Database.first<{ total: number }>(
      "SELECT COUNT(*) AS total FROM uploads WHERE user_id = ?",
      [Number(user.id)],
    );
    const total = Number(totalRow?.total ?? 0);

    return c.json({
      data: rows.map(toPublic),
      meta: { total, page, perPage, lastPage: Math.max(1, Math.ceil(total / perPage)) },
    });
  };

  /** GET /api/uploads/:id: stream the stored file. */
  show = async (c: AppContext) => {
    const row = await this.#load(c);
    await this.authorize(c, "upload.view", row);
    const object = await this.container.storage.get(row.path);

    if (!object) throw HttpError.notFound("File not found in storage");

    const filename = sanitizeFileName(row.original_name).replace(/[^A-Za-z0-9._-]/g, "_");

    return c.body(object.bytes, 200, {
      "content-type": row.mime,
      "content-length": String(object.size),
      "content-disposition": `inline; filename="${filename}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=0, must-revalidate",
    });
  };

  /** DELETE /api/uploads/:id */
  destroy = async (c: AppContext) => {
    const row = await this.#load(c);
    await this.authorize(c, "upload.delete", row);

    await this.container.storage.delete(row.path);
    await Upload.delete(row.id);

    return c.json({ data: { id: row.id, deleted: true } });
  };

  /** Fetch the upload row or 404. Access rights are checked through `authorize()`. */
  async #load(c: AppContext): Promise<UploadRow> {
    const id = this.numericParam(c, "id");

    const row = await Upload.find(id);
    if (!row) throw HttpError.notFound(`Upload with id ${id} not found`);

    return row;
  }
}
